/**
 * Who has to act on a line's rows, and who tells them (agent-chases FR-A2 to A4, B7, DESIGN section 4). The line says what is open; this looks up the
 * accounts behind it and keeps no rule of its own for what is open. A test holds it to the name the dashboard shows.
 */
import { Prisma } from "@prisma/client";
import { HIRING_ROLES, MANDATE_ROLES } from "../access";
import { prisma } from "../db";
import type { Row } from "../home/lines";
import { may, staffFrom, type Level, type Module, type Staff } from "../modules";
import { inScope, type Scope, type Viewer } from "../people/access";
import type { Day } from "../people/fields";
import type { Role } from "../session";
import { MAY_WRITE, pageOf, ripe, type Kind } from "./words";

/** Why it is the accountable person's, without a message. OWN: HR's, or nobody is named. OVER: too late for whoever had to act. */
export type Why = "OWN" | "NO_SIGNIN" | "NO_PAGE" | "NO_REMINDERS" | "NO_CONSENT" | "OVER";
/**
 * `ref`: the row's ID, longer where one row is asked of several. `senderId`: null, the accountable person. `managerId`: their own manager's account, whoever sends. `staff`: they work here. `place`: whose working
 * days count. `away`: on leave the whole of today. `driveId`: the job a candidate is asked about.
 */
export type Asked = { kind: Kind; row: Row; ref: string; userId: string | null; employeeId: string | null; senderId: string | null; managerId: string | null; driveId: string | null; staff: boolean; desk: boolean; place: string | null; away: boolean; why: Why | null };

/** Sees everyone and is nobody, so nothing of anyone's is left out (FR-A2). */
export const everyone = (today: Day): Viewer => ({ userId: "", today, scope: "all", employeeId: null, employed: false, selves: [], reports: [] });

type Person = { id: string; userId: string | null; candidateId: string | null; status: string; locationId: string | null; managerId: string | null; active: boolean; away: boolean };
type Offered = { entityId: string | null; locationId: string | null };
/** One thing asked of one person: an employee, an account, or a candidate for a job. None of them: HR's. `offer`: its sender has to see offers there. */
type Act = { row: Row; ref?: string; employeeId?: string | null; userId?: string | null; desk?: boolean; candidate?: { userId: string | null; driveId: string | null; offer?: Offered } };
type Task = { id: string; owner: string; ownerId: string | null; deskId: string | null; managed: string | null; managerId: string | null };

type Opener = { roles: readonly Role[]; module: Module; level: Level };
const INTERVIEWS: Opener = { roles: [...HIRING_ROLES, "INTERVIEWER"], module: "INTERVIEWS", level: "SEE" }, FIELD: Opener = { roles: MANDATE_ROLES, module: "FIELD", level: "MANAGE" };
/** Who can open the page a kind is done on, where not everyone with a record can. */
const OPENS: Partial<Record<Kind, Opener>> = { times: INTERVIEWS, scorecards: INTERVIEWS, nobody: INTERVIEWS, jobs: { roles: HIRING_ROLES, module: "OPENINGS", level: "MANAGE" }, mandates: FIELD, stages: FIELD };
type Account = { role: Role; staff: Staff | null };
const opens = (o: Opener, u: Account) => o.roles.includes(u.role) || may(u, o.module, o.level);
/** A company-made role writes to a candidate only where it reaches every one of that kind, and may see what the message is about. */
const owns = (u: Account, campus: boolean, offer: boolean) =>
  HIRING_ROLES.some((r) => r === u.role) || (may(u, offer ? "OFFERS" : "INTERVIEWS", "SEE") && may(u, campus ? "CAMPUS" : "OPENINGS", "MANAGE") && (campus ? u.staff?.organisations : u.staff?.openings) === null);

/** Over employees_as_of() t: on leave the whole of that day. Half a day off is a day they are here. */
export const AWAY = (day: Day) => Prisma.sql`((SELECT count(*) FROM "LeaveDay" l JOIN "LeaveRequest" r ON r."id" = l."requestId" WHERE l."employeeId" = t."id" AND l."day" = ${day}::date AND r."state" = 'APPROVED') >= 2)`;
const peopleOn = async (today: Day): Promise<Map<string, Person>> => new Map((await prisma.$queryRaw<Person[]>`
  SELECT t."id", t."userId", e."candidateId", t."status", t."locationId", t."managerId", COALESCE(u."active", false) AS active, ${AWAY(today)} AS away
  FROM employees_as_of(${today}::date) t JOIN "Employee" e ON e."id" = t."id" LEFT JOIN "User" u ON u."id" = t."userId"`).map((p) => [p.id, p]));

/** Of whom each row is asked. The dashboard's rows carry names; these are the same people's IDs. */
async function actsOf(kind: Kind, rows: Row[], people: Map<string, Person>): Promise<Act[]> {
  const ids = rows.map((r) => r.id), part = (r: Row, n: number) => r.id.split(" ")[n], firsts = rows.map((r) => part(r, 0));
  const leads = async () => new Map((await prisma.deskMember.findMany({ where: { lead: true }, select: { deskId: true, employeeId: true } })).map((m) => [m.deskId, m.employeeId]));
  const tasks = async (found: Task[]): Promise<Act[]> => {
    const byId = new Map(found.map((k) => [k.id, k])), lead = await leads();
    return rows.map((row) => {
      const k = byId.get(row.id);
      if (!k) return { row, employeeId: lead.get(part(row, 1)), desk: true }; // things to give back to a desk: "<exit> <desk>"
      if (k.owner === "DESK") return { row, employeeId: lead.get(k.deskId!), desk: true };
      return { row, employeeId: k.owner === "PERSON" ? k.ownerId : k.owner === "MANAGER" ? (k.managed ? people.get(k.managed)?.managerId : k.managerId) : null };
    });
  };
  const applied = async () => new Map((await prisma.application.findMany({ where: { id: { in: firsts } }, select: { id: true, userId: true, opening: { select: { driveId: true, mandate: { select: { assigneeId: true } } } } } })).map((a) => [a.id, a]));
  switch (kind) {
    case "signins": return rows.map((row) => ({ row }));
    case "policies": return rows.map((row) => ({ row, employeeId: part(row, 0) }));
    case "items": {
      const held = new Map((await prisma.$queryRaw<{ id: string; who: string | null }[]>`SELECT DISTINCT ON ("assetId") "assetId" AS id, "holderId" AS who FROM "AssetEntry" WHERE "assetId" = ANY(${ids}) ORDER BY "assetId", "seq" DESC`).map((i) => [i.id, i.who]));
      return rows.map((row) => ({ row, employeeId: held.get(row.id) }));
    }
    case "joining": return tasks(await prisma.$queryRaw<Task[]>`
      SELECT k."id", k."owner", k."ownerId", k."deskId", o."employeeId" AS managed, v."managerId" FROM "JoiningTask" k JOIN "Joining" j ON j."id" = k."joiningId" JOIN "Offer" o ON o."id" = j."offerId" JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" WHERE k."id" = ANY(${ids})`);
    case "exits": return tasks(await prisma.$queryRaw<Task[]>`
      SELECT k."id", k."owner", k."ownerId", k."deskId", p."employeeId" AS managed, NULL AS "managerId" FROM "ExitTask" k JOIN "Exit" e ON e."id" = k."exitId" JOIN "EmploymentPeriod" p ON p."id" = e."periodId" WHERE k."id" = ANY(${ids})`);
    case "documents": case "unanswered": {
      const offers = new Map((await prisma.$queryRaw<(Offered & { id: string; userId: string; driveId: string | null })[]>`
        SELECT o."id", o."candidateId" AS "userId", o."driveId", v."entityId", v."locationId" FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" WHERE o."id" = ANY(${ids})`).map((o) => [o.id, o]));
      return rows.flatMap((row) => { const o = offers.get(row.id); return o ? [{ row, candidate: { userId: o.userId, driveId: o.driveId, offer: o } }] : []; });
    }
    case "verifications": case "expiring": {
      const of = await applied();
      return rows.flatMap((row) => { const a = of.get(part(row, 0)); return a ? [{ row, candidate: { userId: a.userId, driveId: a.opening.driveId } }] : []; });
    }
    case "stages": { const of = await applied(); return rows.map((row) => ({ row, userId: of.get(row.id)?.opening.mandate?.assigneeId })); }
    case "mandates": { const of = new Map((await prisma.mandate.findMany({ where: { id: { in: ids } }, select: { id: true, assigneeId: true } })).map((m) => [m.id, m.assigneeId])); return rows.map((row) => ({ row, userId: of.get(row.id) })); }
    case "jobs": { const of = new Map((await prisma.opening.findMany({ where: { id: { in: ids } }, select: { id: true, createdById: true } })).map((o) => [o.id, o.createdById])); return rows.map((row) => ({ row, userId: of.get(row.id) })); }
    case "times": case "scorecards": {
      const of = new Map((await prisma.interviewBooking.findMany({ where: { id: { in: ids } }, select: { id: true, interviewerId: true, studentId: true, interviewerYesAt: true, studentYesAt: true, askedAt: true, round: { select: { driveId: true } } } })).map((b) => [b.id, b]));
      return rows.flatMap((row): Act[] => {
        const b = of.get(row.id);
        if (!b || kind === "scorecards") return [{ row, userId: b?.interviewerId }];
        const ref = `${b.id} ${+(b.askedAt ?? 0)}`; // another time is another thing to answer
        return [...(b.interviewerYesAt ? [] : [{ row, ref: `${ref} I`, userId: b.interviewerId }]), ...(b.studentYesAt ? [] : [{ row, ref: `${ref} C`, candidate: { userId: b.studentId, driveId: b.round.driveId } }])];
      });
    }
    case "nobody": {
      const named = new Map((await prisma.driveRound.findMany({ where: { id: { in: firsts } }, select: { id: true, interviewerIds: true } })).map((r) => [r.id, r.interviewerIds]));
      const gave = new Set((await prisma.interviewHours.findMany({ where: { hours: { not: [] } }, select: { userId: true } })).map((h) => h.userId));
      return rows.flatMap((row): Act[] => { const due = (named.get(part(row, 0)) ?? []).filter((u) => !gave.has(u)); return due.length ? due.map((userId) => ({ row, ref: `${row.id} ${userId}`, userId })) : [{ row }]; });
    }
  }
}

/** What is far enough along to ask about, of whom and by whom. */
export async function whoFor(kind: Kind, all: Row[], today: Day): Promise<Asked[]> {
  const rows = all.filter((r) => ripe(kind, r, today) !== "no");
  if (!rows.length) return [];
  const people = await peopleOn(today), acts = await actsOf(kind, rows, people), here = (p: Person | undefined) => (p && p.status !== "left" ? p : undefined);
  const byAccount = new Map([...people.values()].flatMap((p) => (p.userId ? [[p.userId, p] as const] : []))), byCandidate = new Map([...people.values()].flatMap((p) => (p.candidateId ? [[p.candidateId, p] as const] : [])));
  const drives = [...new Set(acts.flatMap((a) => a.candidate?.driveId ?? []))], candidates = [...new Set(acts.flatMap((a) => a.candidate?.userId ?? []))];
  const [jobs, agreed] = !acts.some((a) => a.candidate) ? [[], []] : await Promise.all([
    prisma.$queryRaw<{ id: string; ownerId: string; place: string | null; campus: boolean; mandate: boolean; assigneeId: string | null }[]>`
      SELECT d."id", p."id" IS NULL AS campus, COALESCE(p."createdById", d."createdById") AS "ownerId", p."locationId" AS place, m."id" IS NOT NULL AS mandate, m."assigneeId" FROM "Drive" d LEFT JOIN "Opening" p ON p."driveId" = d."id" LEFT JOIN "Mandate" m ON m."openingId" = p."id" WHERE d."id" = ANY(${drives})`,
    prisma.$queryRaw<{ key: string }[]>`
      SELECT a."userId" || ' ' || p."driveId" AS key FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" LEFT JOIN "FieldIdentity" i ON i."applicationId" = a."id"
      WHERE a."userId" = ANY(${candidates}) AND (strpos(a."consentText", ${MAY_WRITE}) > 0 OR strpos(i."consentText", ${MAY_WRITE}) > 0)`,
  ]);
  const jobOf = new Map(jobs.map((j) => [j.id, j])), yes = new Set(agreed.map((a) => a.key));
  /** Where a candidate works here by now, it is their record that counts. */
  const found = acts.map((a) => {
    const c = a.candidate, p = a.employeeId ? people.get(a.employeeId) : c ? c.userId ? [byAccount.get(c.userId), byCandidate.get(c.userId)].find((x) => x?.status === "active" || x?.status === "notice") : undefined : here(byAccount.get(a.userId ?? ""));
    return { ...a, person: p, asked: a.employeeId ? p?.userId ?? null : c ? p?.userId ?? c.userId : a.userId ?? null };
  });
  const users = new Map((await prisma.user.findMany({
    where: { id: { in: [...new Set([...found.flatMap((a) => a.asked ?? []), ...jobs.flatMap((j) => [j.ownerId, j.assigneeId ?? []].flat())])] } }, select: { id: true, role: true, active: true, workReminder: { select: { off: true } }, employeeAccess: { select: { everyone: true, entityIds: true, locationIds: true } },
      staffAccess: { include: { role: { select: { name: true, levels: true, ticks: true } } } } } })).map((u) => [u.id, { ...u, staff: u.staffAccess && staffFrom(u.staffAccess.role, u.staffAccess, []) }]));

  /** Their manager today, or the next one up who is here and can sign in. */
  const above = (p: Person): string | null => {
    const passed = new Set<string>();
    for (let m = people.get(p.managerId ?? ""); m && !passed.has(m.id); m = people.get(m.managerId ?? "")) {
      if (m.userId && m.active && !m.away && (m.status === "active" || m.status === "notice")) return m.userId;
      passed.add(m.id);
    }
    return null;
  };
  /** Whoever owns a candidate's job, if they are here and may see what it is about (BR-5). */
  const owner = (c: NonNullable<Act["candidate"]>): string | null => {
    const job = jobOf.get(c.driveId ?? ""), u = users.get((job?.mandate ? job.assigneeId : job?.ownerId) ?? ""), p = byAccount.get(u?.id ?? "");
    if (!job || !u?.active || p?.away || p?.status === "left" || !(job.mandate ? opens(FIELD, u) : owns(u, job.campus, !!c.offer))) return null;
    const scope: Scope | null = u.role === "SUPER_ADMIN" || u.employeeAccess?.everyone ? "all" : u.employeeAccess;
    return job.mandate || !c.offer || inScope(scope, c.offer) ? u.id : null;
  };
  return found.map(({ row, ref = row.id, desk = false, candidate: c, person: p, asked, employeeId }) => {
    const u = users.get(asked ?? ""), staff = !c || !!p, needs = OPENS[kind], page = pageOf([{ kind, day: row.since, staff, desk }]);
    const why = (): Why | null => {
      if (ripe(kind, row, today) === "over") return "OVER";
      if (!employeeId && !c && !asked) return "OWN";
      if (!u?.active || (employeeId && !here(p))) return "NO_SIGNIN";
      if (page.startsWith("/me") ? u.role !== "CANDIDATE" || u.id !== c?.userId : needs && !opens(needs, u)) return "NO_PAGE";
      if (u.workReminder?.off) return "NO_REMINDERS";
      return !staff && !yes.has(`${c!.userId} ${c!.driveId}`) ? "NO_CONSENT" : null;
    };
    return { kind, row, ref, userId: u?.id ?? null, employeeId: p?.id ?? null, senderId: p && staff ? above(p) : c ? owner(c) : null, managerId: people.get(p?.managerId ?? "")?.userId ?? null, driveId: c?.driveId ?? null, staff, desk, place: p ? p.locationId : jobOf.get(c?.driveId ?? "")?.place ?? c?.offer?.locationId ?? null, away: p?.away ?? false, why: why() };
  });
}
