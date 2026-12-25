// Stops startup unless the database keeps companies apart (hrms-foundation, ADR-007): the app's login must not be able to
// switch the lock off, and every table must have it. scripts/serve.mjs imports this first; it also runs on its own.
import { PrismaClient } from "@prisma/client";

const UNLOCKED = ["RateLimit", "_prisma_migrations"]; // hold no company data

const url = new URL(process.env.DATABASE_URL);
url.searchParams.set("options", "-c app.company=home"); // as src/lib/db.ts connects
const db = new PrismaClient({ datasourceUrl: url.toString() });
const [{ strong }] = await db.$queryRaw`
  SELECT r.rolsuper OR r.rolbypassrls OR EXISTS (
    SELECT 1 FROM pg_class c WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind IN ('r', 'p') AND pg_has_role(current_user, c.relowner, 'MEMBER')
  ) AS strong FROM pg_roles r WHERE r.rolname = current_user`;
// Views and foreign tables cannot carry the lock, so none is allowed.
const open = await db.$queryRaw`
  SELECT c.relname::text AS name FROM pg_class c
  WHERE c.relnamespace = current_schema()::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND NOT (c.relname = ANY(${UNLOCKED}))
    AND NOT (c.relrowsecurity AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)) ORDER BY 1`;
// Behind a connection pooler that drops the setting, every page would be empty and nobody could sign in.
const told = open.length > 0 || (await db.$queryRaw`SELECT app_company() AS id`)[0].id === "home";
await db.$disconnect();

if (strong) console.error("[lock] The site must use the limited login axiom_app. This login could read every company's records. Not starting.");
if (open.length) console.error(`[lock] Tables or views without a company lock: ${open.map((t) => t.name).join(", ")}. Not starting.`);
if (!told) console.error("[lock] The database connection does not keep the company it is given. Not starting.");
if (strong || open.length || !told) process.exit(1);
