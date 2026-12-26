import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { loadAndValidateEnv } from './server/envConfig.ts';
import { createErpRouter } from './server/erpRoutes.ts';
import { initializeErpStore, parseCookiesHeader, SESSION_COOKIE_NAME, verifySessionToken } from './server/erpStore.ts';
import { createDistributedRateLimiter, getRateLimiterStatus } from './server/rateLimiter.ts';
import { checkPostgresHealth, getPostgresReadinessStatus } from './server/pgAdapter.ts';

dotenv.config();

const app = express();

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

app.get('/api/health', (_req, res) => {
  const envCfg = loadAndValidateEnv();
  res.json({
    ok: true,
    service: 'dharmendra-erp-api',
    env: envCfg.appEnv,
    timestamp: new Date().toISOString(),
    postgres: getPostgresReadinessStatus().driverStatus,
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
  workspaceName?: string;
  shortages?: Array<{ itemCode: string; name: string; netPurchaseQty: number; uom: string }>;
  expiringLots?: Array<{ itemCode: string; controlNo: string; retestDate: string }>;
}

app.post('/api/alerts/email', async (req, res) => {
  const body = (req.body ?? {}) as EmailAlertPayload;
  const recipient = typeof body.recipient === 'string' ? body.recipient.trim() : '';

  if (!recipient || !recipient.includes('@')) {
    res.status(400).json({ ok: false, error: 'A valid recipient email address is required.' });
    return;
  }

  const shortages = Array.isArray(body.shortages) ? body.shortages : [];
  const expiringLots = Array.isArray(body.expiringLots) ? body.expiringLots : [];
  const workspaceName = typeof body.workspaceName === 'string' && body.workspaceName.trim()
    ? body.workspaceName.trim()
    : 'Dharmendra';

  const subject = `[URGENT REORDER] ${workspaceName}: ${shortages.length} Shortage(s), ${expiringLots.length} Retest Alert(s)`;
  const lines: string[] = [
    `Inventory & MRP Urgent Alert — ${workspaceName}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'CRITICAL MATERIAL SHORTAGES (NET PO REQUIRED):',
    ...(shortages.length > 0
      ? shortages.map((s) => `- ${s.itemCode} | ${s.name}: Order ${s.netPurchaseQty.toFixed(3)} ${s.uom}`)
      : ['- None']),
    '',
    'DUE RETEST / NEAR EXPIRY LOTS:',
    ...(expiringLots.length > 0
      ? expiringLots.map((e) => `- ${e.itemCode} (Control ${e.controlNo}): Retest ${e.retestDate}`)
      : ['- None']),
  ];

  res.status(410).json({
    ok: false,
    error: 'External SMTP/Resend email dispatch is disabled. Alerts are tracked inside the ERP workspace.',
  });
});

async function startServer() {
  const envCfg = loadAndValidateEnv();
  app.set('trust proxy', envCfg.trustProxyHops);
  const isProd = envCfg.isProduction;

  if (isProd) {
    const pgHealth = await checkPostgresHealth();
    if (!pgHealth.ok) {
      if (envCfg.strictProductionSecrets) {
        throw new Error(
          `[FATAL PRODUCTION DB ERROR] Refusing to start without verified PostgreSQL connection (STRICT_PRODUCTION_SECRETS=true): ${pgHealth.error}`
        );
      }
      console.warn(
        `[Dharmendra ERP Startup Warning] PostgreSQL not yet connected (${pgHealth.error}). Using local store fallback until DATABASE_URL is configured and STRICT_PRODUCTION_SECRETS=true is enabled.`
      );
    }
  }

  await initializeErpStore();

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist = isProd && fs.existsSync(distIndex);

  if (isProd && !fs.existsSync(distIndex)) {
    throw new Error(
      `[FATAL PRODUCTION BUILD ERROR] Missing "${distIndex}". Run "npm run build" before starting in production.`
    );
  }

  if (!useStaticDist) {
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends (globalThis.HTMLElement || class {}) {}
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'API endpoint not found.' });
        return;
      }
      if (!fs.existsSync(distIndex)) {
        res.status(503).send('Application build is in progress. Please retry in a moment.');
        return;
      }
      res.sendFile(distIndex);
    });
  }

  const listenPort = isProd ? Number(process.env.PORT) || 3000 : 3000;
  app.listen(listenPort, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${listenPort}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
