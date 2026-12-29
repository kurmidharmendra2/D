import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { sendApiError, sendClassifiedApiError } from './server/apiResponse.ts';
import { createExpressApp, ensureAppReady } from './server/app.ts';

function isBundledProductionServer(): boolean {
  const entry = process.argv[1] || '';
  return entry.includes('dist-server') || entry.endsWith('server.js');
}

function createFailClosedConfigApp(bootstrapErr: unknown): express.Express {
  const fallbackApp = express();
  fallbackApp.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      success: true,
      service: 'dharmendra-erp-api',
      runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
      postgres: 'CONNECTION_ERROR',
      persistenceMode: 'SERVER_CONFIG_ERROR',
      data: {},
      message: 'Server is running in fail-closed diagnostic mode due to configuration error.',
    });
  });
  fallbackApp.use('/api', (req, res) => {
    sendClassifiedApiError(req, res, bootstrapErr, 'startup_config');
  });
  return fallbackApp;
}

async function startServer() {
  const isBundled = isBundledProductionServer();
  const rawEnv = (process.env.APP_ENV || process.env.NODE_ENV || '').trim().toLowerCase();
  const isProd = rawEnv === 'production' || rawEnv === 'prod' || isBundled;

  const listenPort = Number(process.env.PORT) || 3000;
  let app: express.Express;
  let bootstrapFailed = false;

  try {
    app = createExpressApp();
  } catch (err) {
    bootstrapFailed = true;
    console.error('[Dharmendra ERP Startup Config Error] Running fail-closed HTTP listener:', err instanceof Error ? err.message : err);
    app = createFailClosedConfigApp(err);
  }

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist = isProd && fs.existsSync(distIndex);

  if (!useStaticDist && !isBundled) {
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
  } else if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        sendApiError(res, 404, 'NOT_FOUND', `API endpoint not found: ${req.method} ${req.path || ''}`);
        return;
      }
      if (!fs.existsSync(distIndex)) {
        res.status(503).send('Application build is in progress. Please retry in a moment.');
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(distIndex);
    });
  } else {
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        sendApiError(res, 404, 'NOT_FOUND', `API endpoint not found: ${req.method} ${req.path || ''}`);
        return;
      }
      res.status(503).send('Application static assets are missing. Run "npm run build" before starting.');
    });
  }

  // Bind PORT immediately so Cloud Run / container health probes pass without blocking on external DBs.
  await new Promise<void>((resolve, reject) => {
    const server = app.listen(listenPort, '0.0.0.0', () => {
      console.log(`Server listening on http://0.0.0.0:${listenPort}`);
      resolve();
    });
    server.on('error', reject);
  });

  if (!bootstrapFailed) {
    // Initialize store/DB asynchronously; /api/* readiness gate awaits this and fails closed on errors.
    void ensureAppReady().catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[Dharmendra ERP Startup Warning] Store/DB initialization failed (API routes fail closed with 503): ${msg}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
