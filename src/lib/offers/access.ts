/**
 * Who may see which offer (offer-and-join, DESIGN section 3). The one place that decides: Company Admin, and HR whom Company Admin lets
 * look after people in the offer's legal entity and location. `inScope` answers for one offer and `offerWhere` says the same in SQL.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { inScope, PAGE, viewerFor, type Viewer } from "../people/access";
import { showDay, toDay, type Day } from "../people/fields";
import type { SessionUser } from "../session";
import { DECLINE_REASONS, LIVE, OFFER_STATES, stateOn, type DeclineReason, type OfferState } from "./terms";

export type Place = { entityId: string; locationId: string };

/** For a query over `"OfferVersion" v`, the version that counts. */
function offerWhere(v: Viewer): Prisma.Sql {
  const s = v.scope;
  if (s === "all") return Prisma.sql`true`;
  if (!s || s.entityIds.length + s.locationIds.length === 0) return Prisma.sql`false`;
  return Prisma.join([
    ...(s.entityIds.length ? [Prisma.sql`v."entityId" = ANY(${s.entityIds})`] : []),
    ...(s.locationIds.length ? [Prisma.sql`v."locationId" = ANY(${s.locationIds})`] : []),
  ], " AND ");
}

const item = { select: { id: true, name: true, retiredOn: true } } as const;
const file = { select: { id: true, name: true, size: true, sha256: true } } as const;
const include = {
  candidate: { select: { id: true, name: true, email: true, loginId: true, mustChangePassword: true, lastLoginAt: true, profile: { select: { phone: true } } } },
  drive: { select: { id: true, title: true } },
  versions: {
    orderBy: { number: "desc" },
    include: { entity: item, location: item, department: item, grade: item, designation: item, costCentre: item, manager: { select: { id: true, number: true, name: true } }, letter: file, signed: file },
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
  if (!o || !now || !inScope(v.scope, now)) return null;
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
      SELECT o."id", v."name", v."title", v."number" AS version, e."name" AS entity, l."name" AS location, v."joinOn", o."answerBy", o."createdAt", ${v.userId} = ANY(v."editorIds") AS mine,
        CASE WHEN o."state" = 'SENT' AND o."answerBy" < ${v.today}::date THEN 'EXPIRED' ELSE o."state" END AS state
      FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" JOIN "OrgItem" e ON e."id" = v."entityId" JOIN "OrgItem" l ON l."id" = v."locationId"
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

export type OfferBrief = { id: string; candidateId: string; state: OfferState; mayOpen: boolean };
/** For Company Admin and HR only: a candidate's offers, or a drive's, latest first. All HR may know the state; `mayOpen` says whose is more (D6). */
export function offersFor(v: Viewer, of: { candidateId: string } | { driveId: string }): Promise<OfferBrief[]> {
  return prisma.$queryRaw<OfferBrief[]>`SELECT o."id", o."candidateId", ${offerWhere(v)} AS "mayOpen", CASE WHEN o."state" = 'SENT' AND o."answerBy" < ${v.today}::date THEN 'EXPIRED' ELSE o."state" END AS state
    FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
    WHERE ${"driveId" in of ? Prisma.sql`o."driveId" = ${of.driveId}` : Prisma.sql`o."candidateId" = ${of.candidateId}`} ORDER BY o."createdAt" DESC, o."id"`;
}

export type HistoryLine = { id: string; at: Date; who: string; text: string; note?: string | null };
/** What happened to an offer findOffer gave, latest first, with every new password its person was ever given. The log holds no reasons; the offer does. */
export async function offerHistory(o: Offer): Promise<HistoryLine[]> {
  // Apart, so that opening the letter many times can't push an approval or a new password off the list.
  const kinds = [{ entity: "offer", entityId: o.id, action: { not: "offer.open" } }, { entity: "user", entityId: o.candidateId, action: "reset-password" }, { entity: "offer", entityId: o.id, action: "offer.open" }];
  const log = (await Promise.all(kinds.map((where) => prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 })))).flat()
    .sort((a, b) => +b.createdAt - +a.createdAt || (a.id < b.id ? 1 : -1));
  const names = new Map((await prisma.user.findMany({ where: { id: { in: log.flatMap((l) => l.actorId ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const returned = new Set<number>();
  return log.map((l) => {
    const meta = (l.meta ?? {}) as { version?: number; to?: Day; kind?: string };
    const v = o.versions.find((x) => x.number === meta.version);
    const line = (text: string, note?: string | null) => ({ id: l.id, at: l.createdAt, who: names.get(l.actorId ?? "") ?? "Someone who has left", text, note });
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
      case "offer.open": return line(meta.kind === "SIGNED" ? "Opened the signed copy" : "Opened the letter");
      default: return line("Gave them a new password");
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
 * Of these people, those with a letter behind their sign-in: an offer that was approved and has not ended. Whoever could give them a new
 * password could read it, so that takes someone who may see the offer. An offer never approved is left out: refusing would give it away.
 */
export async function behindOffer(userIds: string[], db: Pick<typeof prisma, "offer"> = prisma): Promise<Map<string, Place>> {
  const rows = await db.offer.findMany({
    where: { candidateId: { in: userIds }, state: { in: LIVE }, versions: { some: { approvedAt: { not: null } } } },
    select: { candidateId: true, live: true, versions: { select: { number: true, entityId: true, locationId: true } } },
  });
  return new Map(rows.map((o) => [o.candidateId, o.versions.find((x) => x.number === o.live)!]));
}
export const mayChangeSignIn = (v: Pick<Viewer, "scope">, behind: Place | undefined) => !behind || inScope(v.scope, behind);

/** Of these people, those whose password, email and account this user has to leave alone. */
export async function signInsKept(u: Pick<SessionUser, "id" | "role" | "email">, userIds: string[]): Promise<Set<string>> {
  const behind = await behindOffer(userIds);
  if (!behind.size) return new Set();
  const v = await viewerFor(u);
  return new Set([...behind].filter(([, place]) => !mayChangeSignIn(v, place)).map(([id]) => id));
}
