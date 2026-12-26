import type { Request, Response } from 'express';
import {
  createExpressApp,
  ensureAppReady,
  flushPendingPostgresWrites,
  refreshStoreFromPostgresIfStale,
} from './app.ts';

const app = createExpressApp();

export default async function handler(req: Request, res: Response): Promise<void> {
  await ensureAppReady();
  await refreshStoreFromPostgresIfStale(2000);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    res.once('finish', done);
    res.once('close', done);
    res.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    app(req, res, (err?: unknown) => {
      if (err) {
        if (!res.headersSent) {
          res.status(500).json({ ok: false, error: 'Internal server error.' });
        }
        done();
        return;
      }
      if (!res.headersSent) {
        res.status(404).json({ ok: false, error: 'API endpoint not found.' });
      }
      done();
    });
  });

  // Ensure any Supabase PostgreSQL state write finishes before Vercel freezes the lambda
  await flushPendingPostgresWrites();
}
