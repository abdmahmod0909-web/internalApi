/**
 * Small in-memory rate limiter (fixed window per key).
 *
 * It protects the public endpoints (sign-in, account requests) from brute
 * force and repeated submissions, and caps how hard a single address can hit
 * the API overall. State lives in this process: on a multi-instance or
 * serverless deployment each instance counts separately, so the limits are a
 * floor of protection there, not an exact global quota.
 */
export interface RateLimitRule {
  /** Attempts allowed inside one window */
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the window resets (for the Retry-After header) */
  retryAfterSec: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_KEYS = 50_000;

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  /** Counts one attempt for `key` and reports whether it is still within `rule`. */
  hit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitResult {
    this.sweep(now);
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + rule.windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    return {
      allowed: bucket.count <= rule.max,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  /** Forget a key, e.g. after a successful sign-in. */
  reset(key: string): void {
    this.buckets.delete(key);
  }

  /** Drops expired buckets so memory stays bounded even under a flood of distinct keys. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000 && this.buckets.size < MAX_TRACKED_KEYS) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
    // Still over the cap with live buckets: drop the oldest entries
    if (this.buckets.size >= MAX_TRACKED_KEYS) {
      let toDrop = this.buckets.size - Math.floor(MAX_TRACKED_KEYS / 2);
      for (const key of this.buckets.keys()) {
        if (toDrop-- <= 0) break;
        this.buckets.delete(key);
      }
    }
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
  /** Every /api call from one address: stops a single client from flooding the server */
  apiPerIp: { max: 1200, windowMs: MINUTE },
  /** Sign-in attempts against one account from one address (password guessing) */
  loginPerIpAndEmail: { max: 8, windowMs: 15 * MINUTE },
  /** Sign-in attempts from one address across all accounts */
  loginPerIp: { max: 50, windowMs: 15 * MINUTE },
  /** Sub admin account requests from one address */
  accessRequestPerIp: { max: 10, windowMs: HOUR },
  /** Sub admin account requests for the same email, whatever the outcome */
  accessRequestPerEmail: { max: 3, windowMs: HOUR },
  /** Team count requests from one sub admin */
  teamLimitRequestPerUser: { max: 5, windowMs: HOUR },
} satisfies Record<string, RateLimitRule>;

/**
 * The caller's address. Forwarded headers are only trusted where a proxy we
 * know sets them (Vercel, or TRUST_PROXY=true behind your own reverse proxy);
 * otherwise a client could fake them to dodge the limits.
 */
export function getClientIp(req: { ip?: string; headers: Record<string, any>; socket?: { remoteAddress?: string } }): string {
  if (process.env.VERCEL || process.env.TRUST_PROXY === 'true') {
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && real.trim()) return real.trim();
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '')).split(',')[0].trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}
