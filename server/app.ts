import express from 'express';
import dotenv from 'dotenv';
import { loadAndValidateEnv } from './envConfig.ts';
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
import { checkPostgresHealth, getPostgresReadinessStatus } from './pgAdapter.ts';

dotenv.config();

export function createExpressApp(): express.Express {
  const app = express();
  const initialCfg = loadAndValidateEnv();
  app.set('trust proxy', process.env.VERCEL === '1' ? 1 : initialCfg.trustProxyHops);

  app.use(express.json({ limit: '15mb' }));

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
      } else if (req.method === 'OPTIONS') {
        res.status(403).json({ ok: false, error: 'Cross-origin request blocked by CORS policy.' });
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

  app.get('/api/health', async (_req, res) => {
    const envCfg = loadAndValidateEnv();
    if (envCfg.databaseUrl && _req.query.checkDb === '1') {
      await checkPostgresHealth();
    }
    const persistence = getPersistenceStatus();
    res.json({
      ok: true,
      service: 'dharmendra-erp-api',
      runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node-server',
      env: envCfg.appEnv,
      timestamp: new Date().toISOString(),
      postgres: getPostgresReadinessStatus().driverStatus,
      persistenceMode: persistence.mode,
      pgVersion: persistence.pgVersion,
      rateLimiter: getRateLimiterStatus().mode,
      secretsMode: envCfg.secretsMode,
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
    })();
  }
  await initPromise;
}

export { flushPendingPostgresWrites, refreshStoreFromPostgresIfStale };
