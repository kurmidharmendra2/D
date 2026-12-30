import express from 'express';
import dotenv from 'dotenv';
import { getPublicConfigDiagnostics, loadAndValidateEnv } from './envConfig.ts';
import { redactSecrets } from './secretRedactor.ts';
import { createErpRouter } from './erpRoutes.ts';
import {
  flushPendingPostgresWrites,
  getPersistenceStatus,
  getStoreRequestWriteMeta,
  initializeErpStore,
  parseCookiesHeader,
  refreshStoreFromPostgresIfStale,
  restoreCachedErpStoreIfUnchanged,
  runWithStoreRequestContext,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from './erpStore.ts';
import { createDistributedRateLimiter, getRateLimiterStatus } from './rateLimiter.ts';
import {
  checkPostgresHealth,
  getPostgresReadinessStatus,
  getPostgresSchemaCheck,
} from './pgAdapter.ts';
import {
  installJsonResponseNormalizer,
  resolveRequestId,
  sendApiError,
  sendClassifiedApiError,
} from './apiResponse.ts';

dotenv.config();

export function createExpressApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  const initialCfg = loadAndValidateEnv();
  app.set('trust proxy', process.env.VERCEL === '1' ? 1 : initialCfg.trustProxyHops);

  app.use(express.json({ limit: '15mb' }));

  installJsonResponseNormalizer(app);

  // Authoritative security-header policy (kept byte-for-byte in sync with vercel.json), strict CORS allowlist (no wildcard '*'), & no-cache on all API endpoints
  const ENFORCED_CSP_POLICY =
    "default-src 'self'; script-src 'self' https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co https://fonts.googleapis.com https://fonts.gstatic.com https://vitals.vercel-insights.com https://va.vercel-scripts.com https://accounts.google.com https://www.googleapis.com; frame-src 'self' blob:; child-src 'self' blob:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none';";

  app.use('/api', (req, res, next) => {
    const requestId = resolveRequestId(req);
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=(self)');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
    res.setHeader('Content-Security-Policy', ENFORCED_CSP_POLICY);

    const origin = String(req.headers.origin || '').trim();
    if (origin) {
      const cfg = loadAndValidateEnv();
      const allowedOrigins = new Set(
        (cfg.frontendUrl || '')
          .split(',')
          .map((o) => o.trim().replace(/\/+$/, ''))
          .filter(Boolean)
      );
      const reqHost = String(req.headers.host || '').trim();
      const sameOriginHttps = reqHost ? `https://${reqHost}` : '';
      const sameOriginHttp = reqHost ? `http://${reqHost}` : '';
      const normalizedOrigin = origin.replace(/\/+$/, '');
      const isAllowed =
        allowedOrigins.has(normalizedOrigin) ||
        normalizedOrigin === sameOriginHttps ||
        normalizedOrigin === sameOriginHttp ||
        (!cfg.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin));

      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Vary', 'Origin');
      } else if (req.method === 'OPTIONS' || !['GET', 'HEAD'].includes(req.method.toUpperCase())) {
        res.status(403).json({
          ok: false,
          code: 'CSRF_ORIGIN_BLOCKED',
          error: 'Cross-origin request blocked by CORS/CSRF origin policy.',
        });
        return;
      }
      if (req.method === 'OPTIONS' && isAllowed) {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(
    '/api/auth/login-password',
    createDistributedRateLimiter({
      name: 'auth_login',
      maxRequests: 15,
      windowMs: 60 * 1000,
      failClosed: true,
      message: 'Too many login attempts from this network. Please wait 60 seconds.',
    })
  );
  app.use(
    '/api/auth/forgot-password-request',
    createDistributedRateLimiter({
      name: 'auth_recovery',
      maxRequests: 8,
      windowMs: 60 * 1000,
      failClosed: true,
      message: 'Too many password recovery requests. Please wait before retrying.',
    })
  );
  app.use(
    '/api/assistant',
    createDistributedRateLimiter({
      name: 'ai_assistant',
      maxRequests: 25,
      windowMs: 60 * 1000,
      message: 'AI assistant rate limit reached. Please retry shortly.',
    })
  );
  app.use(
    '/api/email/send',
    createDistributedRateLimiter({
      name: 'email_send',
      maxRequests: 30,
      windowMs: 60 * 1000,
      message: 'Email sending rate limit reached. Please wait a minute before sending again.',
    })
  );
  app.use(
    '/api/email/sync',
    createDistributedRateLimiter({
      name: 'email_sync',
      maxRequests: 15,
      windowMs: 60 * 1000,
      message: 'Inbox sync rate limit reached. Please wait before syncing again.',
    })
  );
  app.use(
    '/api/email/attachments',
    createDistributedRateLimiter({
      name: 'email_attachments',
      maxRequests: 40,
      windowMs: 60 * 1000,
      message: 'Attachment upload rate limit reached. Please retry shortly.',
    })
  );

  app.get('/api/health', async (_req, res) => {
    const envCfg = loadAndValidateEnv();
    let schemaCheck: Awaited<ReturnType<typeof getPostgresSchemaCheck>> | undefined;
    let healthCheck: Awaited<ReturnType<typeof checkPostgresHealth>> | undefined;
    let dbCheckAttempted = false;
    let dbConnected: boolean | null = null;
    if (envCfg.databaseUrl && _req.query.checkDb === '1') {
      dbCheckAttempted = true;
      healthCheck = await checkPostgresHealth();
      dbConnected = healthCheck.ok;
      schemaCheck = await getPostgresSchemaCheck();
    }
    const pgStatus = getPostgresReadinessStatus();
    const persistence = getPersistenceStatus();
    const configDiagnostics = getPublicConfigDiagnostics({
      dbCheckAttempted,
      dbConnected,
    });
    const publicDbConfig = {
      configured: pgStatus.databaseConfig.configured,
      valid: pgStatus.databaseConfig.valid,
      protocol: pgStatus.databaseConfig.protocol,
      hostname: pgStatus.databaseConfig.hostname,
      port: pgStatus.databaseConfig.port,
      database: pgStatus.databaseConfig.database,
      isPooler: pgStatus.databaseConfig.isPooler,
      hasUsername: pgStatus.databaseConfig.hasUsername,
      hasPassword: pgStatus.databaseConfig.hasPassword,
      sslModeParam: pgStatus.databaseConfig.sslModeParam,
      issues: pgStatus.databaseConfig.issues.map((i) =>
        redactSecrets(i, { maxLength: 240, redactEnvNames: true })
      ),
    };
    const publicDirectDbConfig = pgStatus.directDatabaseConfig
      ? {
          configured: pgStatus.directDatabaseConfig.configured,
          valid: pgStatus.directDatabaseConfig.valid,
          protocol: pgStatus.directDatabaseConfig.protocol,
          hostname: pgStatus.directDatabaseConfig.hostname,
          port: pgStatus.directDatabaseConfig.port,
          database: pgStatus.directDatabaseConfig.database,
          isPooler: pgStatus.directDatabaseConfig.isPooler,
          issues: pgStatus.directDatabaseConfig.issues.map((i) =>
            redactSecrets(i, { maxLength: 240, redactEnvNames: true })
          ),
        }
      : undefined;
    res.json({
      ok: true,
      success: true,
      service: 'dharmendra-erp-api',
      runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node-server',
      env: envCfg.appEnv,
      timestamp: new Date().toISOString(),
      postgres: pgStatus.driverStatus,
      driver: pgStatus.driver,
      ssl: pgStatus.ssl,
      ...(pgStatus.lastError
        ? { postgresHint: redactSecrets(pgStatus.lastError, { maxLength: 240, redactEnvNames: true }) }
        : {}),
      ...(pgStatus.lastDiagnostic
        ? {
            postgresDiagnostic: {
              errorId: pgStatus.lastDiagnostic.errorId,
              category: pgStatus.lastDiagnostic.category,
              code: pgStatus.lastDiagnostic.code,
              timestamp: pgStatus.lastDiagnostic.timestamp,
            },
          }
        : {}),
      ...(schemaCheck ? { schema: schemaCheck } : {}),
      ...(healthCheck?.identity ? { databaseIdentity: healthCheck.identity } : {}),
      ...(healthCheck
        ? {
            checks: {
              ...healthCheck.checks,
              schemaVerified: Boolean(schemaCheck?.checked && schemaCheck.allRequiredMigrationsApplied),
            },
          }
        : {}),
      databaseConfig: publicDbConfig,
      ...(publicDirectDbConfig ? { directDatabaseConfig: publicDirectDbConfig } : {}),
      storageMode: persistence.mode,
      persistenceMode: persistence.mode,
      pgVerified: persistence.pgVerified,
      pgVersion: persistence.pgVersion,
      rateLimiter: getRateLimiterStatus().mode,
      secretsMode: envCfg.secretsMode,
      configDiagnostics,
    });
  });

  // Read-only, zero-secret public integration connectivity summary for the homepage.
  // Never marks an integration "Connected" merely because env vars exist.
  app.get('/api/public/integrations-status', async (req, res) => {
    const envCfg = loadAndValidateEnv();
    const pgStatus = getPostgresReadinessStatus();
    let dbState: 'Connected' | 'Disconnected' | 'Configuration Required' | 'Connection Error' | 'Not Tested' =
      'Configuration Required';
    let dbNote = 'Database connection is not configured on the server.';

    if (envCfg.databaseUrl) {
      if (req.query.checkDb === '1') {
        try {
          const health = await checkPostgresHealth();
          dbState = health.ok ? 'Connected' : 'Connection Error';
          dbNote = health.ok
            ? 'Verified live PostgreSQL query succeeded.'
            : 'Database connection check failed.';
        } catch {
          dbState = 'Connection Error';
          dbNote = 'Unable to verify PostgreSQL connectivity.';
        }
      } else if (pgStatus.driverStatus === 'CONNECTED') {
        dbState = 'Connected';
        dbNote = 'PostgreSQL pool is active and verified.';
      } else if (pgStatus.driverStatus === 'CONNECTION_ERROR') {
        dbState = 'Connection Error';
        dbNote = 'Last PostgreSQL health check reported an error.';
      } else {
        dbState = 'Not Tested';
        dbNote = 'Database configuration present; live check not yet run.';
      }
    }

    const smtpConfigured = Boolean(
      (process.env.SMTP_HOST || '').trim() &&
        (process.env.SMTP_USER || '').trim() &&
        (process.env.SMTP_PASS || '').trim()
    );
    const gmailApiConfigured = Boolean((process.env.GMAIL_CLIENT_ID || '').trim());
    const fast2SmsConfigured = Boolean((process.env.FAST2SMS_API_KEY || '').trim());
    const gcpConfigured = Boolean(
      (process.env.GOOGLE_CLOUD_PROJECT || process.env.GCP_PROJECT || '').trim()
    );
    const awsConfigured = Boolean(
      (process.env.AWS_ACCESS_KEY_ID || '').trim() && (process.env.AWS_REGION || '').trim()
    );
    const supabaseStorageConfigured = Boolean(
      (process.env.SUPABASE_URL || '').trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim()
    );
    const authHealthy = envCfg.secretsMode !== 'EPHEMERAL_FALLBACK' || envCfg.appEnv !== 'production';

    res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      integrations: [
        {
          id: 'supabase_postgres',
          name: 'Supabase / PostgreSQL',
          category: 'Database',
          status: dbState,
          note: dbNote,
        },
        {
          id: 'email_gmail',
          name: 'Gmail / Enterprise Email (SMTP)',
          category: 'Communication',
          status: smtpConfigured || gmailApiConfigured ? 'Not Tested' : 'Configuration Required',
          note:
            smtpConfigured || gmailApiConfigured
              ? 'Provider credentials detected; outbound delivery test not executed from public page.'
              : 'Configure SMTP or Gmail API credentials on the server to enable external dispatch.',
        },
        {
          id: 'fast2sms',
          name: 'Fast2SMS Gateway',
          category: 'Notifications',
          status: fast2SmsConfigured ? 'Not Tested' : 'Configuration Required',
          note: fast2SmsConfigured
            ? 'API key detected; live SMS gateway ping not run publicly.'
            : 'Configure the SMS gateway API key on the server for SMS alerts.',
        },
        {
          id: 'google_cloud',
          name: 'Google Cloud Platform',
          category: 'Cloud Infrastructure',
          status: gcpConfigured ? 'Not Tested' : 'Configuration Required',
          note: gcpConfigured
            ? 'Cloud project variable present; runtime check not run.'
            : 'Optional cloud services require project configuration.',
        },
        {
          id: 'aws',
          name: 'Amazon Web Services (AWS)',
          category: 'Cloud Infrastructure',
          status: awsConfigured ? 'Not Tested' : 'Configuration Required',
          note: awsConfigured
            ? 'AWS credentials detected; connectivity not verified publicly.'
            : 'Configure AWS region and server credentials if using S3/SES.',
        },
        {
          id: 'external_erp',
          name: 'External ERP Interfaces (Shopify / QuickBooks)',
          category: 'ERP Connectors',
          status: 'Configuration Required',
          note: 'Connector endpoints return HTTP 501 until merchant/OAuth credentials are provisioned.',
        },
        {
          id: 'apis_webhooks',
          name: 'REST APIs & Webhooks',
          category: 'Extensibility',
          status: 'Connected',
          note: 'Core Express REST API is responding to health verification.',
        },
        {
          id: 'identity_auth',
          name: 'Identity, Session & MFA Service',
          category: 'Security',
          status: authHealthy ? 'Connected' : 'Configuration Required',
          note: authHealthy
            ? 'Signed session middleware and TOTP MFA endpoints are active.'
            : 'Production authentication and backup encryption key configuration required.',
        },
        {
          id: 'file_storage',
          name: 'File Storage & Document Services',
          category: 'Documents',
          status: supabaseStorageConfigured ? 'Not Tested' : 'Configuration Required',
          note: supabaseStorageConfigured
            ? 'Supabase storage URL detected; bucket write test not run publicly.'
            : 'Configure object storage credentials for external bucket persistence.',
        },
        {
          id: 'payment_statutory',
          name: 'Payment & Statutory APIs (GST / e-Way)',
          category: 'Finance & Tax',
          status: 'Configuration Required',
          note: 'Internal GST/e-Way document registers are live; live GSP/payment gateways require external onboarding.',
        },
      ],
    });
  });

  // Fail-closed readiness gate: lets the HTTP server bind PORT immediately for Cloud Run
  // health checks while ensuring ERP API routes never run against an uninitialized or invalid DB.
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/public/integrations-status') {
      next();
      return;
    }
    try {
      await ensureAppReady();
      next();
    } catch (err) {
      sendClassifiedApiError(req, res, err, 'api_readiness_gate');
    }
  });

  // Durable commit barrier: every mutating /api route must await database commit before
  // returning a 2xx response. On conflict or DB write failure, rolls back in-memory state
  // (if unchanged) and returns HTTP 409/503 instead of a fake success response.
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method !== 'POST' && method !== 'PUT' && method !== 'PATCH' && method !== 'DELETE') {
      next();
      return;
    }
    runWithStoreRequestContext(() => {
      const origJson = res.json.bind(res);
      let awaitingCommit = false;
      res.json = ((body: unknown) => {
        const ctx = getStoreRequestWriteMeta();
        const statusCode = res.statusCode || 200;
        const bodyIsFailure =
          body &&
          typeof body === 'object' &&
          !Array.isArray(body) &&
          ((body as Record<string, unknown>).ok === false ||
            (body as Record<string, unknown>).success === false);

        if (awaitingCommit || !ctx || !ctx.didWrite || !ctx.writePromise || statusCode >= 400 || bodyIsFailure) {
          return origJson(body);
        }

        awaitingCommit = true;
        void ctx.writePromise
          .then((commitRes) => {
            if (res.headersSent) return;
            if (!commitRes.ok) {
              if (ctx.preWriteSnapshot) {
                restoreCachedErpStoreIfUnchanged(ctx.preWriteSnapshot, ctx.lastWriteSeq);
              }
              const isConflict = Boolean(commitRes.conflict);
              const errCode = isConflict ? 'STALE_VERSION_CONFLICT' : commitRes.code || 'DB_WRITE_FAILED';
              console.error(
                JSON.stringify({
                  level: 'error',
                  event: 'erp_db_write_failed_alert',
                  requestId: res.getHeader('X-Request-Id'),
                  method: req.method,
                  path: req.path,
                  code: errCode,
                  conflict: isConflict,
                })
              );
              const safeMsg = isConflict
                ? 'Your change conflicted with a concurrent update. Refresh the page and retry.'
                : `Database commit failed; your change was NOT saved. (${commitRes.error || 'Please retry.'})`;
              res.status(isConflict ? 409 : 503);
              origJson({
                ok: false,
                success: false,
                code: errCode,
                error: safeMsg,
                message: safeMsg,
              });
              return;
            }
            origJson(body);
          })
          .catch((err) => {
            if (res.headersSent) return;
            if (ctx.preWriteSnapshot) {
              restoreCachedErpStoreIfUnchanged(ctx.preWriteSnapshot, ctx.lastWriteSeq);
            }
            const errMsg = err instanceof Error ? err.message : 'Database commit failed.';
            const safeMsg = `Database commit failed; your change was NOT saved. (${errMsg})`;
            res.status(503);
            origJson({
              ok: false,
              success: false,
              code: 'DB_WRITE_FAILED',
              error: safeMsg,
              message: safeMsg,
            });
          });
        return res;
      }) as typeof res.json;
      next();
    });
  });

  app.use('/api', createErpRouter());

  function requireIntegrationAuth(req: express.Request, res: express.Response): boolean {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieToken = parseCookiesHeader(req.headers.cookie)[SESSION_COOKIE_NAME] || '';
    const token = bearer || cookieToken;
    const claims = token ? verifySessionToken(token) : null;
    if (!claims) {
      res.status(401).json({ ok: false, error: 'Authentication required for external integration endpoints.' });
      return false;
    }
    return true;
  }

  app.post('/api/integrations/shopify/sync', (req, res) => {
    if (!requireIntegrationAuth(req, res)) return;
    res.status(501).json({
      ok: false,
      status: 'PENDING_CONFIGURATION',
      integration: 'SHOPIFY',
      error: 'Shopify API integration is not configured. Configure store domain and server-side API credentials before running live sync.',
    });
  });

  app.post('/api/integrations/quickbooks/sync', (req, res) => {
    if (!requireIntegrationAuth(req, res)) return;
    res.status(501).json({
      ok: false,
      status: 'PENDING_CONFIGURATION',
      integration: 'QUICKBOOKS',
      error: 'QuickBooks API integration is not configured. Configure OAuth credentials on the server before running live accounting sync.',
    });
  });

  interface EmailAlertPayload {
    recipient?: string;
  }

  app.post('/api/alerts/email', async (req, res) => {
    const body = (req.body ?? {}) as EmailAlertPayload;
    const recipient = typeof body.recipient === 'string' ? body.recipient.trim() : '';
    if (!recipient || !recipient.includes('@')) {
      res.status(400).json({ ok: false, error: 'A valid recipient email address is required.' });
      return;
    }
    res.status(410).json({
      ok: false,
      error: 'External SMTP/Resend email dispatch is disabled. Alerts are tracked inside the ERP workspace.',
    });
  });

  // Guaranteed JSON 404 for unmatched /api/* routes (prevents Vite SPA HTML fallback on unknown API paths)
  app.use('/api', (req, res) => {
    sendApiError(res, 404, 'NOT_FOUND', `API endpoint not found: ${req.method} ${req.path || ''}`);
  });

  // Global JSON error handler (catches body-parser SyntaxError/413, thrown route errors, and async rejections)
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    sendClassifiedApiError(req, res, err, 'express_error_middleware');
  });

  return app;
}

let initPromise: Promise<void> | null = null;
export async function ensureAppReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const envCfg = loadAndValidateEnv();
      if (envCfg.isProduction && envCfg.strictProductionSecrets) {
        const pgHealth = await checkPostgresHealth();
        if (!pgHealth.ok) {
          throw new Error(
            `[FATAL PRODUCTION DB ERROR] Refusing to start without verified PostgreSQL connection (STRICT_PRODUCTION_SECRETS=true): ${pgHealth.error}`
          );
        }
      }
      await initializeErpStore();
    })().catch((err) => {
      // Reset so subsequent requests can retry cleanly after a transient DB outage
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
}

export { flushPendingPostgresWrites, refreshStoreFromPostgresIfStale };
