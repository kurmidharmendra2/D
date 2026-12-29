import express from 'express';
import dotenv from 'dotenv';
import { getSafeConfigDiagnostics, loadAndValidateEnv } from './envConfig.ts';
import { createErpRouter } from './erpRoutes.ts';
import {
  flushPendingPostgresWrites,
  getPersistenceStatus,
  initializeErpStore,
  parseCookiesHeader,
  refreshStoreFromPostgresIfStale,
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
  sendApiError,
  sendClassifiedApiError,
} from './apiResponse.ts';

dotenv.config();

export function createExpressApp(): express.Express {
  const app = express();
  const initialCfg = loadAndValidateEnv();
  app.set('trust proxy', process.env.VERCEL === '1' ? 1 : initialCfg.trustProxyHops);

  app.use(express.json({ limit: '15mb' }));

  installJsonResponseNormalizer(app);

  // Security headers, strict CORS allowlist (no wildcard '*'), & no-cache on all API endpoints
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=(self)');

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
      message: 'Too many login attempts from this network. Please wait 60 seconds.',
    })
  );
  app.use(
    '/api/auth/forgot-password-request',
    createDistributedRateLimiter({
      name: 'auth_recovery',
      maxRequests: 8,
      windowMs: 60 * 1000,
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
    let dbCheckAttempted = false;
    let dbConnected: boolean | null = null;
    if (envCfg.databaseUrl && _req.query.checkDb === '1') {
      dbCheckAttempted = true;
      const health = await checkPostgresHealth();
      dbConnected = health.ok;
      schemaCheck = await getPostgresSchemaCheck();
    }
    const pgStatus = getPostgresReadinessStatus();
    const persistence = getPersistenceStatus();
    const configDiagnostics = getSafeConfigDiagnostics({
      dbCheckAttempted,
      dbConnected,
    });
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
      ...(pgStatus.lastError ? { postgresHint: pgStatus.lastError } : {}),
      ...(pgStatus.lastDiagnostic ? { postgresDiagnostic: pgStatus.lastDiagnostic } : {}),
      ...(schemaCheck ? { schema: schemaCheck } : {}),
      databaseConfig: pgStatus.databaseConfig,
      ...(pgStatus.directDatabaseConfig ? { directDatabaseConfig: pgStatus.directDatabaseConfig } : {}),
      storageMode: persistence.mode,
      persistenceMode: persistence.mode,
      pgVerified: persistence.pgVerified,
      pgVersion: persistence.pgVersion,
      rateLimiter: getRateLimiterStatus().mode,
      secretsMode: envCfg.secretsMode,
      configDiagnostics,
    });
  });

  // Fail-closed readiness gate: lets the HTTP server bind PORT immediately for Cloud Run
  // health checks while ensuring ERP API routes never run against an uninitialized or invalid DB.
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health') {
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
