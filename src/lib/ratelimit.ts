/**
 * Fixed-window rate limiter shared by every server process (concurrent-load FR-4): one Postgres row
 * per key, counted in a single statement. Unit tests swap in the memory store.
 */
import { sys } from "./db"; // limits are shared by every company and hold no company data

export interface LimitStore {
  /** Counts one hit and returns the number of hits in the current window. */
  hit(key: string, windowMs: number): Promise<number>;
  /** Gives back one hit in the current window; no-op if the key is missing or expired. */
  refund(key: string): Promise<void>;
}

export const pgStore: LimitStore = {
  async hit(key, windowMs) {
    const [r] = await sys.$queryRaw<{ n: number }[]>`
      INSERT INTO "RateLimit" (key, n, "resetAt") VALUES (${key}, 1, now() + ${windowMs}::int * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET
        n = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit".n + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
      RETURNING n`;
    return Number(r.n);
  },
  async refund(key) {
    await sys.$executeRaw`UPDATE "RateLimit" SET n = n - 1 WHERE key = ${key} AND "resetAt" >= now() AND n > 0`;
  },
};

/** Single-process store with the same rules (tests). */
export function memoryStore(sweepAt = 5000) {
  const buckets = new Map<string, { n: number; reset: number }>();
  return {
    async hit(key: string, windowMs: number) {
      const now = Date.now();
      if (buckets.size > sweepAt) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
      const b = buckets.get(key);
      if (!b || b.reset < now) {
        buckets.set(key, { n: 1, reset: now + windowMs });
        return 1;
      }
      return ++b.n;
    },
    async refund(key: string) {
      const b = buckets.get(key);
      if (b && b.reset >= Date.now() && b.n > 0) b.n--;
    },
    size: () => buckets.size,
  };
}

let store: LimitStore = pgStore;
export function _useStore(s: LimitStore) { store = s; }

/** Counts one hit; resolves false once the key is over `limit` in the window. */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  return (await store.hit(key, windowMs)) <= limit;
}

/** Gives back one hit (e.g. after a successful login). */
export async function rateLimitRefund(key: string): Promise<void> {
  await store.refund(key);
}

/** Deletes expired rows; run from the hourly background tick. */
export async function sweepRateLimits(): Promise<number> {
  return sys.$executeRaw`DELETE FROM "RateLimit" WHERE "resetAt" < now()`;
}
