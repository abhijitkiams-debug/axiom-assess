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
  // Exit code: 0 same, 2 different, 1 error.
  const diff = prisma("migrate", "diff", "--from-schema-datasource", SCHEMA, "--to-schema-datamodel", SCHEMA, "--exit-code");
  if (diff !== 0) {
    console.error(diff === 2 ? "[migrate] The database does not match the schema (differences above). Nothing was changed." : "[migrate] The comparison failed. Nothing was changed.");
    process.exit(1);
  }
  if (prisma("migrate", "resolve", "--applied", "0_init", "--schema", SCHEMA) !== 0) process.exit(1);
}
process.exit(prisma("migrate", "deploy", "--schema", SCHEMA) ?? 1);
