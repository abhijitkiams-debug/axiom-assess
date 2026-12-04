import { z } from "zod";

/** What prisma/seed.ts does after the question bank: today's demo data, nothing, or a bootstrap admin (production, SEED_DEMO=0). */
export type SeedPlan =
  | { kind: "demo" }
  | { kind: "skip" }
  | { kind: "no-admin" }
  | { kind: "admin"; email: string; password: string };

const MIN_PASSWORD = 10; // same rule as changePassword in src/app/account/actions.ts

export function seedPlan(env: Record<string, string | undefined>, userCount: number): SeedPlan {
  if (env.SEED_DEMO !== "0") return { kind: "demo" };
  if (userCount > 0) return { kind: "skip" };
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  if (!email || !password) return { kind: "no-admin" };
  if (!z.string().email().safeParse(email).success) throw new Error("ADMIN_EMAIL is not a valid email address.");
  if (password.length < MIN_PASSWORD) throw new Error(`ADMIN_PASSWORD must be at least ${MIN_PASSWORD} characters.`);
  return { kind: "admin", email, password };
}
