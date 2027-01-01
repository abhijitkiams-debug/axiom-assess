/**
 * Who may see which offer (offer-and-join, DESIGN section 3). The one place that decides: Company Admin, and HR whom Company Admin lets
 * look after people in the offer's legal entity and location. Once someone has joined, their offer goes with their record: whoever may
 * manage that today, so never their own. `findOffer` answers for one offer and `offerWhere` says the same in SQL.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { yours } from "../openings/referrals";
import { findPerson, inScope, mayManage, PAGE, peopleWhere, viewerFor, type Viewer } from "../people/access";
import { showDay, toDay, type Day } from "../people/fields";
import { PLAN } from "../plan/rules";
import type { SessionUser } from "../session";
import { DECLINE_REASONS, LIVE, OFFER_STATES, stateOn, type DeclineReason, type OfferState } from "./terms";

export type Place = { entityId: string; locationId: string };

/** For a query over `"Offer" o` and `"OfferVersion" v`, the version that counts. */
export function offerWhere(v: Viewer): Prisma.Sql {
  const s = v.scope;
  if (!s || (s !== "all" && s.entityIds.length + s.locationIds.length === 0)) return Prisma.sql`false`;
  const place = s === "all" ? Prisma.sql`true` : Prisma.join([
    ...(s.entityIds.length ? [Prisma.sql`v."entityId" = ANY(${s.entityIds})`] : []),
    ...(s.locationIds.length ? [Prisma.sql`v."locationId" = ANY(${s.locationIds})`] : []),
  ], " AND ");
  return Prisma.sql`CASE WHEN o."employeeId" IS NULL THEN ${place}
    ELSE o."employeeId" IN (SELECT t."id" FROM employees_as_of(${v.today}::date) t WHERE ${peopleWhere(v, "full")} AND NOT t."id" = ANY(${v.selves})) END`;
}

const item = { select: { id: true, name: true, retiredOn: true } } as const;
const file = { select: { id: true, name: true, size: true, sha256: true } } as const;
const include = {
  candidate: { select: { id: true, name: true, email: true, loginId: true, mustChangePassword: true, lastLoginAt: true, profile: { select: { phone: true } } } },
  drive: { select: { id: true, title: true, opening: { select: { mandate: { select: { id: true, number: true } } } } } },
  joining: { select: { id: true, joinOn: true } },
  versions: {
    orderBy: { number: "desc" },
    include: { entity: item, location: item, department: item, grade: item, designation: item, costCentre: item, manager: { select: { id: true, number: true, name: true } }, letter: file, signed: file, pay: { select: { savedAt: true } }, employer: { select: { id: true, name: true } } },
  },
} satisfies Prisma.OfferInclude;
type Row = Prisma.OfferGetPayload<{ include: typeof include }>;
export type OfferVersion = Row["versions"][number];
export type Offer = Omit<Row, "state" | "answerBy"> & { state: OfferState; answerBy: Day | null; now: OfferVersion };

/** The offer with all its versions, `now` being the one that counts; null when it isn't theirs to see, whether or not it exists. */
export async function findOffer(v: Viewer, id: string, today: Day = v.today): Promise<Offer | null> {
  if (!v.scope || !isId(id)) return null;
  const o = await prisma.offer.findUnique({ where: { id }, include });
  const now = o?.versions.find((x) => x.number === o.live);
  if (!o || !now) return null;
  const record = o.employeeId ? await findPerson(v, o.employeeId, "full") : null;
  if (o.employeeId ? !record || !mayManage(v, record) : !inScope(v.scope, now)) return null;
  const answerBy = o.answerBy && toDay(o.answerBy);
  return { ...o, answerBy, state: stateOn({ state: o.state as OfferState, answerBy }, today), now };
}

/** Which of its files can still be opened. The rest were cleared after it ended. */
export const filesKept = async (o: Offer): Promise<Set<string>> => new Set((await prisma.offerFile.findMany({ where: { offerId: o.id, data: { not: null } }, select: { id: true } })).map((f) => f.id));

export type OfferQuery ={ q: string; state: OfferState | "all"; page: number };
export type OfferRow = { id: string; name: string; title: string; state: OfferState; version: number; entity: string; location: string; joinOn: Date | null; answerBy: Date | null; mine: boolean };

/** One page of offers, those waiting for approval first, and how many there are in each state for the same search. */
export async function listOffers(v: Viewer, x: OfferQuery): Promise<{ rows: OfferRow[]; total: number; counts: Record<OfferState, number> }> {
  const like = `%${x.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const from = Prisma.sql`FROM (
      SELECT o."id", v."name", v."title", v."number" AS version, e."name" AS entity, l."name" AS location, CASE WHEN o."state" IN ('ACCEPTED', 'JOINED') THEN j."joinOn" ELSE v."joinOn" END AS "joinOn", o."answerBy", o."createdAt", ${v.userId} = ANY(v."editorIds") AS mine,
        CASE WHEN o."state" = 'SENT' AND o."answerBy" < ${v.today}::date THEN 'EXPIRED' ELSE o."state" END AS state
      FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" JOIN "OrgItem" e ON e."id" = v."entityId" JOIN "OrgItem" l ON l."id" = v."locationId"
        LEFT JOIN "Joining" j ON j."offerId" = o."id"
      WHERE ${offerWhere(v)} AND (v."name" ILIKE ${like} OR v."title" ILIKE ${like})) t`;
  const [rows, sums] = await Promise.all([
    prisma.$queryRaw<OfferRow[]>`SELECT * ${from} WHERE ${x.state === "all" ? Prisma.sql`true` : Prisma.sql`t.state = ${x.state}`}
      ORDER BY t.state = 'WAITING' DESC, t."createdAt" DESC, t."id" LIMIT ${PAGE} OFFSET ${(x.page - 1) * PAGE}`,
    prisma.$queryRaw<{ state: OfferState; n: number }[]>`SELECT t.state, count(*)::int AS n ${from} GROUP BY t.state`,
  ]);
  const counts = Object.fromEntries(OFFER_STATES.map((s) => [s, sums.find((r) => r.state === s)?.n ?? 0])) as Record<OfferState, number>;
  return { rows, counts, total: x.state === "all" ? sums.reduce((a, r) => a + r.n, 0) : counts[x.state] };
}

/** Offers this person could approve now, for the menu. */
export async function waitingFor(v: Viewer): Promise<number> {
  if (!v.scope) return 0;
  const [r] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
    WHERE o."state" = 'WAITING' AND NOT ${v.userId} = ANY(v."editorIds") AND ${offerWhere(v)}`;
  return r.n;
}

export type OfferBrief = { id: string; candidateId: string; state: OfferState; mayOpen: boolean; /** They joined on it and have left since, so they may get another. */ left: boolean };
/** For Company Admin and HR only: a candidate's offers, or a drive's, latest first. All HR may know the state; `mayOpen` says whose is more (D6). */
export function offersFor(v: Viewer, of: { candidateId: string } | { driveId: string }): Promise<OfferBrief[]> {
  return prisma.$queryRaw<OfferBrief[]>`SELECT o."id", o."candidateId", ${offerWhere(v)} AS "mayOpen", CASE WHEN o."state" = 'SENT' AND o."answerBy" < ${v.today}::date THEN 'EXPIRED' ELSE o."state" END AS state,
      o."employeeId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" p WHERE p."employeeId" = o."employeeId" AND (p."lastDay" IS NULL OR p."lastDay" >= ${v.today}::date)) AS "left"
    FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
    WHERE ${"driveId" in of ? Prisma.sql`o."driveId" = ${of.driveId}` : Prisma.sql`o."candidateId" = ${of.candidateId}`} ORDER BY o."createdAt" DESC, o."id"`;
}

const OPENED: Record<string, string> = { SIGNED: "the signed copy", DOCUMENT: "a document", APPOINTMENT: "the appointment letter", APPOINTMENT_SIGNED: "the signed appointment letter" };
const OPENINGS = ["offer.open", "offer.pay-open"];
export type HistoryLine = { id: string; at: Date; who: string; text: string; note?: string | null };
/** What happened to an offer findOffer gave, latest first, with every new password its person was ever given: whoever gave one could have signed. The log holds no reasons; the offer does. */
export async function offerHistory(o: Offer): Promise<HistoryLine[]> {
  const employee = o.employeeId ? await prisma.employee.findUnique({ where: { id: o.employeeId }, select: { userId: true } }) : null;
  // Apart, so that opening the letter many times can't push an approval or a new password off the list.
  const kinds = [{ entity: "offer", entityId: o.id, action: { notIn: OPENINGS } },{ entity: "user", entityId: { in: [o.candidateId, employee?.userId ?? o.candidateId] }, action: { in: ["reset-password", "recruiter-password"] } }, { entity: "offer", entityId: o.id, action: { in: OPENINGS } }];
  const log = (await Promise.all(kinds.map((where) => prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 })))).flat()
    .sort((a, b) => +b.createdAt - +a.createdAt || (a.id < b.id ? 1 : -1));
  const names = new Map((await prisma.user.findMany({ where: { id: { in: log.flatMap((l) => l.actorId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const returned = new Set<number>();
  return log.map((l) => {
    const meta = (l.meta ?? {}) as { version?: number; to?: Day; kind?: string; what?: string };
    const v = o.versions.find((x) => x.number === meta.version);
    const line = (text: string, note?: string | null) => ({ id: l.id, at: l.createdAt, who: l.actorId === PLAN ? "The hiring plan" : (names.get(l.actorId ?? "") ?? "Someone who has left"), text, note });
    switch (l.action) {
      case "offer.create": case "offer.revise": return line(`Started, version ${meta.version}`);
      case "offer.edit": return line("Changed");
      case "offer.submit": return line("Submitted for approval");
      case "offer.return": {
        const latest = v && !returned.has(v.number); // only the last reason is kept
        if (latest) returned.add(v.number);
        return line("Sent back", latest ? v.returnReason : null);
      }
      case "offer.approve": return line(`Approved and sent, version ${meta.version}`);
      case "offer.extend": return line(`Last day to answer moved to ${showDay(meta.to ?? null)}`);
      case "offer.withdraw": return line("Withdrawn", o.endReason);
      case "offer.accept": return line("Signed and accepted");
      case "offer.decline": return line("Declined", [DECLINE_REASONS[v?.declineReason as DeclineReason], v?.answerNote].filter(Boolean).join(": "));
      case "offer.paper": return line("Recorded as signed on paper", v?.answerNote);
      case "offer.open": return line(`Opened ${OPENED[meta.kind ?? ""] ?? "the letter"}`);
      case "offer.pay": return line("Salary recorded");
      case "offer.pay-open": return line("Opened the salary");
      case "offer.details": return line("Saved their details");
      case "offer.document": return line(`Document ${meta.what}`);
      case "offer.date": return line(`Joining date moved to ${showDay(meta.to ?? null)}`);
      case "offer.check": return line("Background check updated");
      case "offer.hold": return line(meta.what === "lifted" ? "Hold lifted" : "Put on hold");
      case "offer.task": return line(`Task ${meta.what}`);
      case "offer.join": return line("Joined");
      case "offer.no-show": return line("Did not join", o.endReason);
      case "offer.appointment": return line(`Appointment letter ${meta.what}`);
      case "reset-password": return line("Gave them a new password");
      case "recruiter-password": return line("Gave them their first password");
      default: return line("Changed");
    }
  });
}

/** How many others could approve an offer, there or anywhere. */
export async function otherApprovers(v: Viewer, place?: Place): Promise<number> {
  const others = await prisma.user.findMany({
    where: { id: { not: v.userId }, active: true, OR: [{ role: "SUPER_ADMIN" }, { role: "HR", employeeAccess: { isNot: null } }] },
    select: { role: true, employeeAccess: { select: { everyone: true, entityIds: true, locationIds: true } } },
  });
  return others.filter((u) => !place || u.role === "SUPER_ADMIN" || u.employeeAccess!.everyone || inScope(u.employeeAccess, place)).length;
}

/**
 * Of these people, those with a letter behind their sign-in: offers that were approved and have not ended, and those they joined on, whose
 * documents stay. Whoever could give them a new password could read it all, so that takes someone who may see every one of these offers.
 * An offer never approved is left out: refusing would give it away. The place of someone who joined is where they are today.
 * The same goes for identity papers handed in for a mandate, from their yes on (field-hiring FR-B1).
 */
export type Behind = { userId: string; employeeId: string | null; entityId: string | null; locationId: string | null };
export async function behindOffer(userIds: string[], db: Pick<typeof prisma, "$queryRaw"> = prisma): Promise<Map<string, Behind[]>> {
  if (!userIds.length) return new Map();
  const rows = await db.$queryRaw<Behind[]>`SELECT o."candidateId" AS "userId", o."employeeId",
      CASE WHEN o."employeeId" IS NULL THEN v."entityId" ELSE t."entityId" END AS "entityId", CASE WHEN o."employeeId" IS NULL THEN v."locationId" ELSE t."locationId" END AS "locationId"
    FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
    LEFT JOIN employees_as_of((SELECT (now() AT TIME ZONE c."timeZone")::date FROM "Company" c WHERE c."id" = app_company())) t ON t."id" = o."employeeId"
    WHERE o."candidateId" = ANY(${userIds}) AND o."state" = ANY(${[...LIVE, "JOINED"]}) AND EXISTS (SELECT 1 FROM "OfferVersion" a WHERE a."offerId" = o."id" AND a."approvedAt" IS NOT NULL)
    UNION ALL SELECT a."userId", NULL, p."entityId", p."locationId" FROM "FieldIdentity" i JOIN "Application" a ON a."id" = i."applicationId" JOIN "Opening" p ON p."id" = a."openingId"
    WHERE a."userId" = ANY(${userIds}) AND NOT EXISTS (SELECT 1 FROM "Offer" o WHERE o."candidateId" = a."userId" AND o."driveId" = p."driveId" AND o."state" = 'JOINED')`;
  return Map.groupBy(rows, (r) => r.userId);
}
export const mayChangeSignIn = (v: Pick<Viewer, "scope">, behind: Behind[] = []) => behind.every((b) => inScope(v.scope, b));

/** Of these people, those whose password, email and account this user has to leave alone. */
export async function signInsKept(u: Pick<SessionUser, "id" | "role" | "email">, userIds: string[]): Promise<Set<string>> {
  // With a new password whoever referred them could sit their test or answer their offer (openings BR-5).
  const [behind, mine] = await Promise.all([behindOffer(userIds), yours(u.id, { users: userIds })]);
  const kept = new Set(mine.map((x) => x.id));
  if (!behind.size) return kept;
  const v = await viewerFor(u);
  for (const [id, offers] of behind) if (!mayChangeSignIn(v, offers)) kept.add(id);
  return kept;
}
