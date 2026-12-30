import net from 'node:net';
import tls from 'node:tls';
import type express from 'express';
import { loadAndValidateEnv } from './envConfig.ts';

export interface RateLimitPolicy {
  name: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
  /** When true (e.g. login & recovery routes), returns HTTP 503 if the distributed store fails instead of allowing unlimited requests. */
  failClosed?: boolean;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  store: 'MEMORY' | 'REDIS';
}

export interface RateLimitStore {
  consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitCheckResult>;
}

/**
 * Memory sliding-window fallback used when REDIS_URL is not configured.
 */
class MemorySlidingWindowStore implements RateLimitStore {
  private buckets = new Map<string, number[]>();

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitCheckResult> {
    const now = Date.now();
    const recent = (this.buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: oldest + windowMs,
        store: 'MEMORY',
      };
    }
    recent.push(now);
    this.buckets.set(key, recent);
    if (this.buckets.size > 5000) {
      for (const [bKey, timestamps] of this.buckets.entries()) {
        if (!timestamps.length || now - timestamps[timestamps.length - 1] > windowMs) {
          this.buckets.delete(bKey);
        }
      }
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - recent.length),
      resetAtMs: now + windowMs,
      store: 'MEMORY',
    };
  }
}

function encodeRespCommand(args: string[]): string {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    out += `$${Buffer.byteLength(arg, 'utf8')}\r\n${arg}\r\n`;
  }
  return out;
}

function parseRespReplies(buffer: string): Array<string | number | null> {
  const replies: Array<string | number | null> = [];
  let idx = 0;
  while (idx < buffer.length) {
    const type = buffer[idx];
    const lineEnd = buffer.indexOf('\r\n', idx);
    if (lineEnd === -1) break;
    const body = buffer.slice(idx + 1, lineEnd);
    if (type === '+') {
      replies.push(body);
      idx = lineEnd + 2;
    } else if (type === ':') {
      replies.push(Number(body));
      idx = lineEnd + 2;
    } else if (type === '-') {
      throw new Error(`Redis error: ${body}`);
    } else if (type === '$') {
      const len = Number(body);
      if (len === -1) {
        replies.push(null);
        idx = lineEnd + 2;
      } else {
        const end = lineEnd + 2 + len;
        if (buffer.length < end + 2) break;
        replies.push(buffer.slice(lineEnd + 2, end));
        idx = end + 2;
      }
    } else {
      break;
    }
  }
  return replies;
}

/**
 * Zero-dependency Redis RESP2/TLS fixed-window rate-limit store supporting
 * redis:// and rediss:// URIs (e.g. Upstash, Redis Cloud, self-hosted Redis).
 */
export class RedisRateLimitStore implements RateLimitStore {
  private readonly url: URL;
  private readonly timeoutMs: number;

  constructor(redisUrl: string, timeoutMs = 2500) {
    this.url = new URL(redisUrl);
    if (this.url.protocol !== 'redis:' && this.url.protocol !== 'rediss:') {
      throw new Error('REDIS_URL must use redis:// or rediss:// protocol.');
    }
    this.timeoutMs = timeoutMs;
  }

  private execPipeline(commands: string[][]): Promise<Array<string | number | null>> {
    const isTls = this.url.protocol === 'rediss:';
    const host = this.url.hostname;
    const port = Number(this.url.port || (isTls ? 6380 : 6379));
    const username = this.url.username ? decodeURIComponent(this.url.username) : '';
    const password = this.url.password ? decodeURIComponent(this.url.password) : '';

    const fullCommands: string[][] = [];
    if (password) {
      fullCommands.push(username ? ['AUTH', username, password] : ['AUTH', password]);
    }
    const dbPath = this.url.pathname.replace(/^\//, '').trim();
    if (dbPath && /^\d+$/.test(dbPath) && dbPath !== '0') {
      fullCommands.push(['SELECT', dbPath]);
    }
    fullCommands.push(...commands);

    const payload = fullCommands.map(encodeRespCommand).join('');
    const expectedReplies = fullCommands.length;

    return new Promise((resolve, reject) => {
      let settled = false;
      let buffer = '';
      const socket = isTls
        ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
        : net.createConnection({ host, port });

      const finish = (err: Error | null, res?: Array<string | number | null>) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (err) reject(err);
        else resolve(res ?? []);
      };

      socket.setTimeout(this.timeoutMs, () => finish(new Error('Redis rate-limit request timed out.')));
      socket.on('error', (err) => finish(err));
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        try {
          const replies = parseRespReplies(buffer);
          if (replies.length >= expectedReplies) {
            finish(null, replies.slice(replies.length - commands.length));
          }
        } catch (err) {
          finish(err instanceof Error ? err : new Error('Redis protocol error.'));
        }
      });
      socket.on(isTls ? 'secureConnect' : 'connect', () => {
        socket.write(payload);
      });
    });
  }

  async consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitCheckResult> {
    const windowBucket = Math.floor(Date.now() / windowMs);
    const redisKey = `erp:rl:${key}:${windowBucket}`;
    const ttlMs = Math.max(1000, windowMs + 1000);
    const [countRaw, pttlRaw] = await this.execPipeline([
      ['INCR', redisKey],
      ['PEXPIRE', redisKey, String(ttlMs)],
      ['PTTL', redisKey],
    ]);
    const count = Number(countRaw ?? 1);
    const pttl = Number(pttlRaw ?? windowMs);
    const remainingMs = pttl > 0 ? pttl : windowMs;
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      resetAtMs: Date.now() + remainingMs,
      store: 'REDIS',
    };
  }
}

let customStoreOverride: RateLimitStore | null = null;
let cachedRedisUrl: string | null = null;
let cachedRedisStore: RedisRateLimitStore | null = null;
const memoryFallbackStore = new MemorySlidingWindowStore();
let redisWarningShown = false;

export function setDistributedRateLimitStore(store: RateLimitStore | null): void {
  customStoreOverride = store;
}

function resolveActiveStore(): { store: RateLimitStore; isRedis: boolean } {
  if (customStoreOverride) {
    return { store: customStoreOverride, isRedis: true };
  }
  const cfg = loadAndValidateEnv();
  if (cfg.redisUrl) {
    if (cachedRedisUrl !== cfg.redisUrl || !cachedRedisStore) {
      cachedRedisUrl = cfg.redisUrl;
      cachedRedisStore = new RedisRateLimitStore(cfg.redisUrl);
    }
    return { store: cachedRedisStore, isRedis: true };
  }
  return { store: memoryFallbackStore, isRedis: false };
}

export function getRateLimiterStatus(): {
  mode: 'MEMORY_FALLBACK' | 'REDIS_CONFIGURED';
  redisConfigured: boolean;
} {
  const cfg = loadAndValidateEnv();
  return {
    mode: cfg.redisUrl ? 'REDIS_CONFIGURED' : 'MEMORY_FALLBACK',
    redisConfigured: Boolean(cfg.redisUrl),
  };
}

/**
 * Extracts validated client IP using Express req.ip (respecting configured `trust proxy` hops).
 * Never trusts arbitrary spoofed X-Forwarded-For headers directly.
 */
export function resolveTrustedClientIp(req: express.Request): string {
  const raw = (req.ip || req.socket?.remoteAddress || 'unknown').trim();
  const cleaned = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  return cleaned.slice(0, 64) || 'unknown';
}

export function createDistributedRateLimiter(policy: RateLimitPolicy): express.RequestHandler {
  const cfg = loadAndValidateEnv();
  if (cfg.isProduction && !cfg.redisUrl && !redisWarningShown) {
    redisWarningShown = true;
    console.warn(
      '[RateLimiter Warning] REDIS_URL is not configured in production; falling back to per-process memory store.'
    );
  }
  return (req, res, next) => {
    const ip = resolveTrustedClientIp(req);
    const key = `${policy.name}:${ip}`;
    const { store } = resolveActiveStore();
    void store
      .consume(key, policy.maxRequests, policy.windowMs)
      .then((result) => {
        res.setHeader('X-RateLimit-Limit', String(policy.maxRequests));
        res.setHeader('X-RateLimit-Remaining', String(result.remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAtMs / 1000)));
        if (!result.allowed) {
          res.status(429).json({
            ok: false,
            code: 'RATE_LIMITED',
            error: policy.message || 'Too many requests. Please wait before retrying.',
            retryAfterSeconds: Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000)),
          });
          return;
        }
        next();
      })
      .catch(() => {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'rate_limiter_store_error',
            policy: policy.name,
            failClosed: Boolean(policy.failClosed),
          })
        );
        if (policy.failClosed) {
          res.status(503).json({
            ok: false,
            code: 'RATE_LIMIT_UNAVAILABLE',
            error: 'Authentication rate-limit protection is temporarily unavailable. Please retry shortly.',
          });
          return;
        }
        next();
      });
  };
}
