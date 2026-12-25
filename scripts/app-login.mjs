// Runs at startup as the database owner: gives the app's limited login its password, then prints the address the app uses
// from then on (scripts/docker-entrypoint.sh). The password comes from APP_DB_PASSWORD and is never logged.
// The login belongs to the whole Postgres server: two installs on one server would overwrite each other's password.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const password = process.env.APP_DB_PASSWORD ?? "";
if (!/^[\w+/=.~-]{24,200}$/.test(password)) { // the same rule as docker-entrypoint.sh
  console.error("[axiom] APP_DB_PASSWORD must be 24 or more letters, digits or + / = . ~ _ - characters. Generate with: openssl rand -hex 32");
  process.exit(1);
}
// Postgres stores this form as it is. Sending it instead of the password keeps the password out of the server's own log.
const salt = randomBytes(16);
const salted = pbkdf2Sync(password, salt, 4096, 32, "sha256");
const hmac = (text) => createHmac("sha256", salted).update(text).digest();
const verifier = `SCRAM-SHA-256$4096:${salt.toString("base64")}$${createHash("sha256").update(hmac("Client Key")).digest("base64")}:${hmac("Server Key").toString("base64")}`;

const db = new PrismaClient();
try {
  await db.$executeRawUnsafe(`ALTER ROLE axiom_app LOGIN PASSWORD '${verifier}'`);
  // A login may change its own defaults, and they outlive a restart. Clear them, here and for every database.
  await db.$executeRawUnsafe(`ALTER ROLE axiom_app RESET ALL`);
  await db.$executeRawUnsafe(`DO $$ BEGIN EXECUTE format('ALTER ROLE axiom_app IN DATABASE %I RESET ALL', current_database()); END $$`);
} catch (e) {
  console.error(`[axiom] Could not set the app's database login (${e?.meta?.code ?? e?.code ?? "unknown error"}).`);
  process.exit(1);
} finally {
  await db.$disconnect();
}
const url = new URL(process.env.DATABASE_URL);
url.username = "axiom_app";
url.password = encodeURIComponent(password);
process.stdout.write(url.toString());
