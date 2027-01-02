/** Who somebody being added may already be here (experienced-candidates FR-6, BR-2). Only pointed out: a family may share a phone, so HR decides. */
import { Prisma } from "@prisma/client";
import { isHiringAdmin } from "../access";
import { prisma } from "../db";
import { may } from "../modules";
import { phoneOf } from "../openings/applicants";
import { allOpenings, openingsOf } from "../openings/reach";
import type { Tx } from "../people/changes";
import type { SessionUser } from "../session";
import { peopleIn, sightOf } from "../sight";

/** `n` is the place in what was asked. `works` is also someone who left. */
export type Found = { n: number; kind: "waiting" | "applied" | "account" | "works"; id: string; name: string; openingId: string | null; job: string | null };

const [Q, A, P, C, E] = ["q", "a", "p", "c", "e"].map((t) => Prisma.raw(t));
/** By email without case, or the last ten digits of the phone. One question for a whole file. */
export async function already(people: { email: string | null; phone: string | null }[], db: Tx | typeof prisma = prisma): Promise<Found[]> {
  if (!people.some((p) => p.email || p.phone)) return [];
  return db.$queryRaw<Found[]>`
    WITH asked AS MATERIALIZED (SELECT (q.n - 1)::int AS n, lower(q."email") AS email, ${phoneOf(Q)} AS phone FROM unnest(${people.map((p) => p.email)}::text[], ${people.map((p) => p.phone)}::text[]) WITH ORDINALITY AS q("email", "phone", n)),
    known AS MATERIALIZED (
      SELECT 'waiting' AS kind, p."id", p."name", lower(p."email") AS email, ${phoneOf(P)} AS phone, NULL AS "openingId" FROM "Prospect" p
      UNION ALL SELECT CASE WHEN m."userId" IS NULL THEN 'applied' ELSE 'account' END, COALESCE(m."userId", m."id"), m."name", lower(a."email"), ${phoneOf(A)}, CASE WHEN m."userId" IS NULL THEN m."openingId" END
        FROM "Application" a JOIN "Application" m ON m."id" = COALESCE(a."sameAsId", a."id") WHERE a."withdrawnAt" IS NULL AND m."withdrawnAt" IS NULL
      UNION ALL SELECT 'account', u."id", u."name", lower(u."email"), ${phoneOf(C)}, NULL FROM "User" u LEFT JOIN "CandidateProfile" c ON c."userId" = u."id" WHERE u."role" = 'CANDIDATE'
      UNION ALL SELECT 'works', COALESCE(w."id", u."id"), u."name", lower(u."email"), NULL, NULL FROM "User" u LEFT JOIN "Employee" w ON w."userId" = u."id" WHERE u."role" <> 'CANDIDATE'
      UNION ALL SELECT 'works', w."id", w."name", lower(w."workEmail"), NULL, NULL FROM "Employee" w
      UNION ALL SELECT 'works', w."id", w."name", lower(e."personalEmail"), ${phoneOf(E)}, NULL FROM "EmployeePrivate" e JOIN "Employee" w ON w."id" = e."employeeId"),
    hit AS (SELECT q.n, k.* FROM asked q JOIN known k ON k.email = q.email UNION ALL SELECT q.n, k.* FROM asked q JOIN known k ON k.phone = q.phone)
    SELECT DISTINCT ON (h.n, h.kind, h."id") h.n, h.kind, h."id", h."name", h."openingId", d."title" AS job
    FROM hit h LEFT JOIN "Opening" o ON o."id" = h."openingId" LEFT JOIN "Drive" d ON d."id" = o."driveId" ORDER BY h.n, h.kind, h."id"`;
}

/** As this reader may know it. Somebody they may not see has no words: all they learn is that the details are in use here. */
export type Told = { n: number; text: string | null; href: string | null };
export async function tell(u: SessionUser, found: Found[], db: Tx | typeof prisma = prisma): Promise<Told[]> {
  const hr = isHiringAdmin(u), ids = (kind: Found["kind"], of: (f: Found) => string | null) => [...new Set(found.filter((f) => f.kind === kind).flatMap((f) => of(f) ?? []))];
  const jobs = ids("applied", (f) => f.openingId), accounts = ids("account", (f) => f.id);
  const [openings, people] = await Promise.all([
    hr || !jobs.length ? jobs : may(u, "OPENINGS", "SEE") ? db.opening.findMany({ where: { AND: [{ id: { in: jobs } }, openingsOf(u)] }, select: { id: true } }).then((r) => r.map((x) => x.id)) : [],
    hr || !accounts.length ? accounts : may(u, "CANDIDATES", "SEE") || u.role === "COLLEGE_ADMIN" ? db.user.findMany({ where: { AND: [{ id: { in: accounts } }, peopleIn(sightOf(u))] }, select: { id: true } }).then((r) => r.map((x) => x.id)) : [],
  ]);
  const told = found.map((f): Told => {
    const say = (text: string | null, href: string | null = null) => ({ n: f.n, text, href });
    if (f.kind === "waiting" && allOpenings(u, "SEE")) return say(`${f.name}, with no job yet`, `/console/candidates/waiting/${f.id}`);
    if (f.kind === "applied" && openings.includes(f.openingId!)) return say(`${f.name}, in ${f.job}`, `/console/openings/${f.openingId}/${f.id}`);
    if (f.kind === "account" && people.includes(f.id)) return say(f.name, `/console/candidates/${f.id}`);
    return say(f.kind === "works" && hr ? "Someone who works or worked here" : null);
  });
  return told.filter((t, i) => told.findIndex((x) => x.n === t.n && x.text === t.text && x.href === t.href) === i);
}
