/** Simple in-memory fixed-window limiter (per process). Use Redis in multi-instance deployments. */
const buckets = new Map<string, { n: number; reset: number }>();
const SWEEP_AT = 5000;

/** Counts one hit; returns false once the key is over `limit` in the window. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > SWEEP_AT) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    return 1 <= limit;
  }
  b.n++;
  return b.n <= limit;
}

/** Gives back one hit (e.g. after a successful login). No-op if the bucket is missing or expired. */
export function rateLimitRefund(key: string): void {
  const b = buckets.get(key);
  if (b && b.reset >= Date.now() && b.n > 0) b.n--;
}

export function _bucketCount() { return buckets.size; }
