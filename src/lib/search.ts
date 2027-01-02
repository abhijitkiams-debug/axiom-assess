/**
 * Search over records (easy-to-use FR-4 to FR-6). It has no rule of its own about who sees what: each kind is asked of the function that makes its list, so a
 * result is never somebody the reader couldn't open there. Questions to a desk, harassment, papers and private details aren't asked about at all (BR-4).
 */
import { Prisma } from "@prisma/client";
import { sees } from "./access";
import { listCandidates, seesExperienced } from "./candidates/list";
import { prisma } from "./db";
import { codeOf, listMandates, mandateFilter } from "./field/mandates";
import { reachOf, within, type Reach } from "./field/reach";
import { listOpenings } from "./openings/openings";
import { openingsOf } from "./openings/reach";
import { companyToday, listDirectory, listPeople, viewerFor } from "./people/access";
import { STATUS_LABEL } from "./people/fields";
import type { SessionUser } from "./session";
import { drivesIn, sightOf } from "./sight";
import { candidateWhere } from "./students";

export type Found = { href: string; label: string; note: string };
/** `all`: its whole list, looked through for the same words. `failed`: it couldn't be read, which isn't the same as nobody. */
export type FoundKind = { title: string; items: Found[]; all?: string; failed?: true };

export const SHORTEST = 2, LONGEST = 80;
const FEW = 5;

export async function search(u: SessionUser, typed: string): Promise<FoundKind[]> {
  const q = typed.trim(), organisation = u.role === "COLLEGE_ADMIN", reach = reachOf(u);
  if (q.length < SHORTEST || q.length > LONGEST) return [];
  const to = (path: string, more = {}) => `${path}?${new URLSearchParams({ q, ...more })}`;
  const kind = async (title: string, may: boolean, read: () => Promise<Found[]>, all?: string): Promise<FoundKind[]> => {
    if (!may) return [];
    try {
      const items = (await read()).slice(0, FEW);
      return items.length ? [{ title, items, ...(all && { all }) }] : [];
    } catch (e) {
      console.error(`[search] ${title} couldn't be searched: ${e instanceof Error ? e.name : "unknown"}`); // never the message: it may repeat what was typed
      return [{ title, items: [], failed: true }];
    }
  };
  const mine = new Set<string>(); // found as an employee, so not once more as a colleague
  const employees = () => kind("Employees", sees(u, "EMPLOYEES"), async () => {
    const v = await viewerFor(u, undefined, "EMPLOYEES");
    if (!v.scope) return [];
    const { rows } = await listPeople(v, { asOf: v.today, q, status: "all", page: 1 });
    for (const p of rows) mine.add(p.id);
    return rows.map((p) => ({ href: `/console/employees/${p.id}`, label: p.name, note: p.status === "active" ? p.number : `${p.number}, ${STATUS_LABEL[p.status].toLowerCase()}` }));
  }, to("/console/employees", { status: "all" }));
  const colleagues = () => kind("Colleagues", true, async () => {
    const { rows } = await listDirectory(await viewerFor(u), q, 1);
    return rows.filter((p) => !mine.has(p.id)).map((p) => ({ href: `/my/chart/people/${p.id}`, label: p.name, note: [p.designation, p.location].filter(Boolean).join(", ") }));
  }, to("/my/directory"));
  return (await Promise.all([
    employees().then(async (found) => [...found, ...(await colleagues())]),
    kind("Candidates", organisation || sees(u, "CANDIDATES"), () => candidates(u, q), to("/console/candidates")),
    kind("People in mandates", !!reach, () => inMandates(reach!, q)),
    kind("Jobs", sees(u, "OPENINGS"), async () => (await listOpenings({ q, state: "all", page: 1, within: openingsOf(u) })).rows.map((o) => ({ href: `/console/openings/${o.id}`, label: o.drive.title, note: o.location?.name ?? "" })), to("/console/openings")),
    kind("Mandates", !!reach, async () => (await listMandates(u, mandateFilter({ q, status: "all" }), await companyToday()))!.rows.map((m) => ({ href: `/console/mandates/${m.id}`, label: `${m.code} ${m.city}, ${m.lender}`, note: m.state })), to("/console/mandates", { status: "all" })),
    kind("Drives", organisation || sees(u, "CAMPUS"), () => drives(u, q)),
  ])).flat();
}

/** As their page has it: students alone for whoever may not see openings. */
async function candidates(u: SessionUser, q: string): Promise<Found[]> {
  if (seesExperienced(u)) return (await listCandidates(u, { tab: "all", q, page: 1, size: FEW })).rows.map((c) => ({ href: c.href, label: c.name, note: c.organisation ?? c.jobs[0]?.title ?? "No job yet" }));
  const rows = await prisma.user.findMany({ where: candidateWhere(sightOf(u), { q, students: true }), orderBy: { name: "asc" }, take: FEW, select: { id: true, name: true, college: { select: { name: true } } } });
  return rows.map((c) => ({ href: `/console/candidates/${c.id}`, label: c.name, note: c.college?.name ?? "" }));
}

/** Everyone in the reader's mandates, found by what a mandate's own page finds them by. */
async function inMandates(r: Reach, q: string): Promise<Found[]> {
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, digits = q.replace(/\D/g, "");
  const rows = await prisma.$queryRaw<{ id: string; name: string; mandateId: string; number: number; city: string }[]>`
    SELECT a."id", a."name", m."id" AS "mandateId", m."number", c."name" AS city FROM "Mandate" m JOIN "Application" a ON a."openingId" = m."openingId" AND a."sameAsId" IS NULL JOIN "FieldItem" c ON c."id" = m."cityId"
    WHERE ${within(r)} AND (a."name" ILIKE ${like} OR a."email" ILIKE ${like} ${digits.length >= 4 ? Prisma.sql`OR strpos(regexp_replace(a."phone", '[^0-9]', '', 'g'), ${digits}) > 0` : Prisma.empty}) ORDER BY a."name", a."id" LIMIT ${FEW}`;
  return rows.map((p) => ({ href: `/console/mandates/${p.mandateId}/${p.id}`, label: p.name, note: `${codeOf(p.number)} ${p.city}` }));
}

async function drives(u: SessionUser, q: string): Promise<Found[]> {
  const title = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const; // a job's rounds are under Jobs
  const rows = await prisma.drive.findMany({ where: { AND: [{ opening: null }, drivesIn(sightOf(u))], title }, orderBy: { createdAt: "desc" }, take: FEW, select: { id: true, title: true, role: { select: { name: true } } } });
  return rows.map((d) => ({ href: `/console/drives/${d.id}`, label: d.title, note: d.role.name }));
}
