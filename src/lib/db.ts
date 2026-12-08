import { PrismaClient } from "@prisma/client";

const g = globalThis as unknown as { prisma?: PrismaClient };
// Pool size set on purpose (concurrent-load FR-3): processes × DB_POOL_SIZE must stay under Postgres' max_connections.
function datasourceUrl() {
  const u = process.env.DATABASE_URL;
  if (!u || /[?&]connection_limit=/.test(u)) return undefined;
  return `${u}${u.includes("?") ? "&" : "?"}connection_limit=${Number(process.env.DB_POOL_SIZE) || 10}`;
}
const url = datasourceUrl();
export const prisma = g.prisma ?? new PrismaClient(url ? { datasourceUrl: url } : undefined);
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
