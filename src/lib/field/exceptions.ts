/** Asking to be let off one rule, for one person, until one day (field-hiring FR-A11, BR-3, AC-5). What isn't on this list can't even be asked for. */
import { Prisma } from "@prisma/client";
import { isHiringAdmin, isId } from "../access";
import { prisma } from "../db";
import { notYours } from "../openings/referrals";
import { peopleWrite, Refused } from "../people/changes";
import { addDays, isDay, type Day } from "../people/fields";
import { listed, MAY_REQUIRE, type MayRequire } from "./details";
import { noAadhaar } from "./identity";
import { codeOf } from "./mandates";
import { PAPER_NAME } from "./paper-list";
import { personFor } from "./people";
import { reachOf, within, type Reader } from "./reach";
import { WAITS, type Waits } from "./stage";

const IN_STAGE: Record<Waits, string> = { SOURCING: "in Sourcing", ROUND: "in the rounds", PAPERS: "for the selection form", OFFER: "for the offer", FIRST_VISIT: "for the first visit" };
const NOT_FOUND = "Person not found. Reload the page.";

/** What could be asked for about this person now, as they stand: the choices of the form, and all that is accepted. */
export function mayAsk(p: { stage: string; missing: string[]; papers?: { id: string; name: string }[]; round: { id: string; title: string; proof: boolean | null; picture: boolean } | null }):{ rule: string; label: string }[] {
  const waits = WAITS.find((w) => w === p.stage);
  return [
    ...(waits ? [{ rule: `TIME:${waits}`, label: `More time ${IN_STAGE[waits]}` }] : []),
    ...p.missing.filter((k): k is MayRequire => Object.hasOwn(MAY_REQUIRE, k)).map((k) => ({ rule: `FIELD:${k}`, label: `Go on without: ${listed([k])}` })),
    ...(p.round?.proof && !p.round.picture ? [{ rule: `PICTURE:${p.round.id}`, label: `No picture of ${p.round.title}` }] : []),
    ...(p.papers ?? []).map((x) => ({ rule: `PAPER:${x.id}`, label: `Go on without: ${x.name}` })),
  ];
}

export async function askException(u: Reader, mandateId: string, applicationId: string, rule: string, why: string, today: Day): Promise<string> {
  const p = await personFor(u, mandateId, applicationId, today);
  if (!p) throw new Refused(NOT_FOUND);
  const [kind, of = ""] = rule.split(":");
  if (!mayAsk(p).some((r) => r.rule === rule)) {
    if (kind === "TIME" && WAITS.some((w) => w === of)) throw new Refused("They aren't at that stage. Reload the page.");
    if (kind === "FIELD" && Object.hasOwn(MAY_REQUIRE, of)) throw new Refused("That detail isn't missing. Reload the page.");
    if (kind === "PAPER") throw new Refused("That paper isn't missing. Reload the page.");
    if (kind === "PICTURE") throw new Refused("They aren't in that round, or its picture is there. Reload the page.");
    throw new Refused("An exception to that can't be asked for.");
  }
  const reason = why.trim();
  if (!reason || reason.length > 500) throw new Refused("Say why, in up to 500 characters.");
  noAadhaar(reason);
  return peopleWrite(async (tx) => {
    if (await tx.fieldException.count({ where: { applicationId, rule, answeredAt: null } })) throw new Refused("This has already been asked, and waits for HR.");
    const { id } = await tx.fieldException.create({ data: { applicationId, rule, why: reason, askedById: u.id }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: u.id, action: "field.exception.ask", entity: "application", entityId: applicationId, meta: { id, rule } } });
    return id;
  });
}

/** HR answers, never on their own request nor about someone of their own. A yes has a last day. */
export async function answerException(u: Reader, id: string, x: { yes: boolean; until: Day | null; note: string }, today: Day): Promise<void> {
  if (!isHiringAdmin(u) || !(await reachOf(u))) throw new Refused("Only HR can answer this.");
  const note = x.note.trim();
  if (note.length > 500) throw new Refused("Keep the note to 500 characters.");
  noAadhaar(note);
  if (x.yes && !(isDay(x.until) && x.until >= today && x.until <= addDays(today, 90))) throw new Refused("Choose the last day: today or later, within 90 days.");
  await peopleWrite(async (tx) => {
    const e = isId(id) ? await tx.fieldException.findUnique({ where: { id }, select: { applicationId: true, askedById: true, answeredAt: true, rule: true } }) : null;
    if (!e) throw new Refused("Request not found. Reload the page.");
    if (e.answeredAt) throw new Refused("This was answered already. Reload the page.");
    if (e.askedById === u.id) throw new Refused("This is your own request. Someone else in HR has to answer it.");
    await notYours(u.id, { applications: [e.applicationId] }, tx);
    await tx.fieldException.update({ where: { id }, data: { yes: x.yes, until: x.yes ? new Date(x.until!) : null, answer: note || null, answeredById: u.id, answeredAt: new Date() }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: u.id, action: "field.exception.answer", entity: "application", entityId: e.applicationId, meta: { id, rule: e.rule, yes: x.yes, until: x.yes ? x.until : null } } });
  });
}

export type ExceptionRow = {
  id: string; applicationId: string; name: string; mandateId: string; code: string; what: string; why: string; askedBy: string | null; askedById: string; askedAt: Date;
  state: "ASKED" | "YES" | "NO" | "ENDED"; until: Day | null; answer: string | null; answeredBy: string | null;
};
/** What was asked for, in words. `named`: its round or paper. */
export const asked = (rule: string, named: string | null) => {
  const [kind, of] = rule.split(":");
  return kind === "PAPER" ? `Go on without: ${named ?? "a paper"}` : kind === "TIME" ? `More time ${IN_STAGE[of as Waits] ?? ""}` : kind === "PICTURE" ? `No picture of ${named ?? "a round"}` : `Go on without: ${listed([of as MayRequire])}`;
};
/** Those waiting first, then the newest answers; with `applicationId`, one person's. Null: nothing to do with field hiring. */
export async function listExceptions(u: Reader, today: Day, applicationId?: string): Promise<ExceptionRow[] | null> {
  const r = await reachOf(u);
  if (!r) return null;
  const rows = await prisma.$queryRaw<(Omit<ExceptionRow, "code" | "what" | "state"> & { number: number; rule: string; round: string | null; yes: boolean | null })[]>`
    SELECT e."id", e."applicationId", a."name", m."id" AS "mandateId", m."number", e."rule", COALESCE(q."title", ${PAPER_NAME}) AS round, e."why", x."name" AS "askedBy", e."askedById", e."askedAt", e."yes", e."until"::text AS until, e."answer", y."name" AS "answeredBy"
    FROM "FieldException" e JOIN "Application" a ON a."id" = e."applicationId" JOIN "Mandate" m ON m."openingId" = a."openingId"
      LEFT JOIN "User" x ON x."id" = e."askedById" LEFT JOIN "User" y ON y."id" = e."answeredById" LEFT JOIN "DriveRound" q ON e."rule" = 'PICTURE:' || q."id"
    WHERE ${within(r)} ${applicationId ? Prisma.sql`AND a."id" = ${applicationId}` : Prisma.empty} ORDER BY e."answeredAt" IS NOT NULL, CASE WHEN e."answeredAt" IS NULL THEN e."askedAt" END, e."answeredAt" DESC, e."id" LIMIT 200`;
  return rows.map(({ number, rule, round, yes, ...e }) => ({ ...e, code: codeOf(number), what: asked(rule, round), state: yes === null ? "ASKED" : !yes ? "NO" : e.until! < today ? "ENDED" : "YES" }));
}
