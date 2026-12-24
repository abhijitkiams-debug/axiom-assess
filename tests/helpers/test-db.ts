/** A throwaway Postgres database per test. TEST_DATABASE_URL must be a server used only for tests, with rights to create databases. */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const admin = process.env.TEST_DATABASE_URL;
export const hasTestDb = !!admin;

export type TestDb = { url: string; query: <T = Record<string, unknown>>(sql: string) => Promise<T[]>; drop: () => Promise<void> };

async function onServer(sql: string) {
  const c = new PrismaClient({ datasourceUrl: admin });
  try { await c.$executeRawUnsafe(sql); } finally { await c.$disconnect(); }
}

export async function testDb(): Promise<TestDb> {
  if (!admin) throw new Error("TEST_DATABASE_URL is not set");
  const name = `axiom_test_${randomBytes(6).toString("hex")}`;
  await onServer(`CREATE DATABASE "${name}"`);
  const u = new URL(admin);
  u.pathname = `/${name}`;
  const db = new PrismaClient({ datasourceUrl: u.toString() });
  return {
    url: u.toString(),
    query: <T,>(sql: string) => db.$queryRawUnsafe<T[]>(sql),
    drop: async () => { await db.$disconnect(); await onServer(`DROP DATABASE "${name}" WITH (FORCE)`); },
  };
}

/** Runs a command against `url`; returns its exit code and combined output. */
export function run(cmd: string, args: string[], url: string) {
  const r = spawnSync(cmd, args, { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
export const prismaCli = (args: string[], url: string) => run("node_modules/.bin/prisma", args, url);
