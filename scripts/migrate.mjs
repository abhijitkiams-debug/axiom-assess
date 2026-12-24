// Applies prisma/migrations at startup (ADR-006). A database from before migrations is adopted as `0_init`, but only
// when it matches the schema exactly; otherwise nothing is changed and startup stops.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";

const cli = createRequire(import.meta.url).resolve("prisma/build/index.js");
const prisma = (...args) => spawnSync(process.execPath, [cli, ...args], { stdio: "inherit" }).status;
const SCHEMA = "prisma/schema.prisma";

const db = new PrismaClient();
const [{ tables, history }] = await db.$queryRaw`SELECT to_regclass('"User"') IS NOT NULL AS tables, to_regclass('_prisma_migrations') IS NOT NULL AS history`;
await db.$disconnect();

if (tables && !history) {
  console.log("[migrate] Existing database without migration history; comparing it with the schema…");
  // Compared with the schema as it was at 0_init, since later migrations have not run yet. Exit code: 0 same, 2 different, 1 error.
  const diff = prisma("migrate", "diff", "--from-schema-datasource", SCHEMA, "--to-schema-datamodel", "prisma/migrations/0_init/schema.prisma", "--exit-code");
  if (diff !== 0) {
    console.error(diff === 2 ? "[migrate] The database does not match the schema (differences above). Nothing was changed." : "[migrate] The comparison failed. Nothing was changed.");
    process.exit(1);
  }
  if (prisma("migrate", "resolve", "--applied", "0_init", "--schema", SCHEMA) !== 0) process.exit(1);
}
const status = prisma("migrate", "deploy", "--schema", SCHEMA) ?? 1;
if (status !== 0) {
  // Each migration is one transaction that also records itself, so an unfinished one changed nothing. Prisma's mark for it
  // would stop every version from starting, the previous one included. Clear it, then fail as usual.
  const failed = await db.$queryRaw`SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`.catch(() => null);
  await db.$disconnect();
  if (!failed) console.error("[migrate] Failed (see above), and the database could not be asked which migrations are unfinished.");
  for (const { name } of failed ?? []) {
    console.error(`[migrate] ${name} did not finish and changed nothing. Clearing its mark so the next start can try again.`);
    prisma("migrate", "resolve", "--rolled-back", name, "--schema", SCHEMA);
  }
}
process.exit(status);
