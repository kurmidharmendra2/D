import type { Request, Response } from 'express';
import {
  createExpressApp,
  ensureAppReady,
  flushPendingPostgresWrites,
  refreshStoreFromPostgresIfStale,
} from './app.ts';
import { getPublicConfigDiagnostics, getSafeConfigDiagnostics } from './envConfig.ts';
import { buildErrorEnvelope, classifyServerError, resolveRequestId, sanitizeErrorForLog } from './apiResponse.ts';

let cachedApp: ReturnType<typeof createExpressApp> | null = null;
let cachedAppInitError: unknown = null;

function getOrCreateApp() {
  if (cachedApp) return cachedApp;
  try {
    cachedApp = createExpressApp();
    cachedAppInitError = null;
    return cachedApp;
  } catch (err) {
    cachedAppInitError = err;
    throw err;
  }
}

// Eager init wrapped safely so missing/invalid env vars never crash module import with HTML 500
try {
  cachedApp = createExpressApp();
} catch (err) {
  cachedAppInitError = err;
  console.error(`[Dharmendra ERP Vercel Init Error] ${sanitizeErrorForLog(err)}`);
}

function writeJsonFallback(
  req: Request,
  res: Response,
  err: unknown,
  area: string
): void {
  const errWithId = err as { errorId?: string; diagnostic?: { errorId?: string } } | null | undefined;
  const errorId = errWithId?.diagnostic?.errorId || errWithId?.errorId || resolveRequestId(req);
  const classified = classifyServerError(err);
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      scope: 'erp_vercel_handler_error',
      area,
      errorId,
      method: req.method,
      path: String(req.url || '').split('?')[0],
      status: classified.status,
      code: classified.code,
      detail: sanitizeErrorForLog(err),
    })
  );
  if (res.headersSent) return;
  try {
    res.statusCode = classified.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const envelope = buildErrorEnvelope(classified.code, classified.message, errorId);
    res.end(
      JSON.stringify(
        classified.code === 'SERVER_CONFIG_ERROR'
          ? { ...envelope, configDiagnostics: getSafeConfigDiagnostics() }
          : envelope
      )
    );
  } catch {
    // Response stream already closed
  }
}

export default async function handler(req: Request, res: Response): Promise<void> {
  const cleanUrl = String(req.url || '').split('?')[0];
  const isHealthCheck = cleanUrl === '/api/health';

  let app: ReturnType<typeof createExpressApp>;
  try {
    app = cachedApp ?? getOrCreateApp();
  } catch (err) {
    if (isHealthCheck) {
      const diagnostics = getPublicConfigDiagnostics();
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.end(
        JSON.stringify({
          ok: false,
          success: false,
          service: 'dharmendra-erp-api',
          runtime: 'vercel-serverless',
          code: 'SERVER_CONFIG_ERROR',
          configDiagnostics: diagnostics,
          message:
            'Production configuration is incomplete. Review configDiagnostics and update Vercel Environment Variables.',
          timestamp: new Date().toISOString(),
        })
      );
      return;
    }
    writeJsonFallback(req, res, cachedAppInitError ?? err, 'app_bootstrap');
    return;
  }

  // Always allow /api/health to respond with live diagnostics even if DB is currently unreachable
  if (!isHealthCheck) {
    try {
      await ensureAppReady();
      await refreshStoreFromPostgresIfStale(2000);
    } catch (err) {
      writeJsonFallback(req, res, err, 'store_init_or_refresh');
      return;
    }
  }

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      res.once('finish', done);
      res.once('close', done);
      res.once('error', (err) => {
        console.warn(`[Dharmendra ERP Vercel Stream Error] ${sanitizeErrorForLog(err)}`);
        done();
      });
      app(req, res, (err?: unknown) => {
        if (err) {
          writeJsonFallback(req, res, err, 'express_dispatch');
          done();
          return;
        }
        if (!res.headersSent) {
          const errorId = resolveRequestId(req);
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          res.end(JSON.stringify(buildErrorEnvelope('NOT_FOUND', 'API endpoint not found.', errorId)));
        }
        done();
      });
    });
  } catch (err) {
    writeJsonFallback(req, res, err, 'request_execution');
    return;
  }

  // Ensure any Supabase PostgreSQL state write finishes before Vercel freezes the lambda
  try {
    await flushPendingPostgresWrites();
  } catch (err) {
    console.warn(`[Dharmendra ERP Vercel Flush Warning] ${sanitizeErrorForLog(err)}`);
  }
}
