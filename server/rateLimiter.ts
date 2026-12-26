import type express from 'express';
import { loadAndValidateEnv } from './envConfig.ts';

export interface RateLimitPolicy {
  name: string;
  maxRequests: number;
  windowMs: number;
  message?: string;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
  store: 'MEMORY' | 'REDIS_PENDING_DRIVER';
}

export interface RateLimitStore {
  consume(key: string, maxRequests: number, windowMs: number): Promise<RateLimitCheckResult>;
}

/**
 * Memory sliding-window fallback used when REDIS_URL is not connected.
 * Note: For multi-instance production deployments, wire a Redis client (e.g. ioredis)
 * into DistributedRateLimitStore so limits synchronize across instances.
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

let activeStore: RateLimitStore = new MemorySlidingWindowStore();
let redisWarningShown = false;

export function setDistributedRateLimitStore(store: RateLimitStore): void {
  activeStore = store;
}

export function getRateLimiterStatus(): { mode: 'MEMORY_FALLBACK' | 'REDIS_CONFIGURED'; redisConfigured: boolean } {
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
  // Strip IPv4-mapped IPv6 prefix ::ffff:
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
    void activeStore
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
        // Fail-open gracefully if store encounters transient error; log internally
        console.error(`[RateLimiter Error] Policy ${policy.name} check failed.`);
        next();
      });
  };
}
