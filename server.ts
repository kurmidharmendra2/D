import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createExpressApp, ensureAppReady } from './server/app.ts';
import { loadAndValidateEnv } from './server/envConfig.ts';
import { checkPostgresHealth } from './server/pgAdapter.ts';

const app = createExpressApp();

async function startServer() {
  const envCfg = loadAndValidateEnv();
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

  await ensureAppReady();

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
