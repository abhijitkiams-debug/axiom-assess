/**
 * From an accepted offer to an employee (offer-and-join Part B; DESIGN sections 2, 3 and 7). HR's writes go through `start` and `save`, like
 * the offer's own: only for someone who may see the offer, and only from the revision they saw. What the joiner sends moves no revision, so
 * it is never in HR's way; it holds the offer's row instead, so it can't cross a withdrawal.
 */
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { desksOf } from "../desks/desks";
import { inLetter } from "../field/pay-parts";
import { fillAbout } from "../people/about";
import { inScope, mayManage, PAGE, personOn, type Person, type Viewer } from "../people/access";
import { addEmployeeIn, peopleWrite, Refused, rehireIn, savePrivateIn, Stale, type Private, type Tx, type Values } from "../people/changes";
import { addDays, FIELD_LABEL, isDay, NUMBER_RULE, showDay, toDay, type Day, type Field } from "../people/fields";
import { findOffer, offerWhere, type Offer } from "./access";
import type { Checked } from "./files";
import { isTheirs, ITEMS, log, putFile, reasonFrom, recordLetter, RELOAD, salaryOf, save, signLetter, start, THEIR_LETTER, type Signature, type Typed } from "./offers";
import { OWNERS, taskFrom, type DocumentAsk, type Owner, type TaskInput } from "./setup";
import { can, type Action, type OfferState } from "./terms";

const actor = (v: Viewer) => ({ id: v.userId, today: v.today });
const MAX_FILES = 15, MAX_TASKS = 60;

/* ------------------------------ Reading ------------------------------ */

export const CHECKS = { NOT_NEEDED: "Not needed", IN_PROGRESS: "In progress", CLEAR: "Clear", CONCERN: "Concern" } as const;
export type Check = keyof typeof CHECKS;
export const DETAILS = { personalEmail: "personal email", phone: "phone", birthDate: "date of birth", address: "address", emergencyName: "emergency contact", emergencyPhone: "emergency contact’s phone" } as const satisfies Record<keyof Private, string>;
const DETAIL_KEYS = Object.keys(DETAILS) as (keyof Private)[];

export type Document = { id: string; documentId: string; name: string; type: string; review: "WAITING" | "ACCEPTED" | "AGAIN"; reviewReason: string | null };
export type Task = { id: string; name: string; owner: Owner; ownerId: string | null; deskId: string | null; kindId: string | null; ownerName: string; days: number; due: Day; done: boolean };

const include = {
  tasks: { include: { person: { select: { number: true, name: true } }, desk: { select: { name: true } }, kind: { select: { name: true } } }, orderBy: [{ days: "asc" }, { id: "asc" }] },
  letter: { select: { id: true, name: true } },
  offer: { select: { state: true, files: { where: { kind: "DOCUMENT", data: { not: null } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, documentId: true, name: true, type: true, review: true, reviewReason: true } } } },
} satisfies Prisma.JoiningInclude;

/** Everything about an offer's joining, for someone findOffer let in. Null before it is first accepted. */
export async function joiningOf(o: { id: string }) {
  const j = await prisma.joining.findUnique({ where: { offerId: o.id }, include });
  if (!j) return null;
  const { offer, tasks, joinOn: on, documents, personalEmail, phone, birthDate, address, emergencyName, emergencyPhone, check, ...rest } = j;
  const joinOn = toDay(on);
  return {
    ...rest, joinOn, state: offer.state as OfferState, check: check as Check, documents: documents as DocumentAsk[], files: offer.files as Document[],
    details: { personalEmail, phone, birthDate: birthDate && toDay(birthDate), address, emergencyName, emergencyPhone } satisfies Private,
    tasks: tasks.map((t): Task => ({ id: t.id, name: t.name, owner: t.owner as Owner, ownerId: t.ownerId, deskId: t.deskId, kindId: t.kindId, ownerName: t.person ? `${t.person.number} · ${t.person.name}` : t.desk ? [t.desk.name, t.kind?.name].filter(Boolean).join(": ") : OWNERS[t.owner as Owner], days: t.days, due: addDays(joinOn, t.days), done: !!t.doneAt })),
  };
}
export type Joining = NonNullable<Awaited<ReturnType<typeof joiningOf>>>;

/** What the joiner still has to give: details, then required documents. One that HR sent back counts as missing. */
export const missingOf = (j: Pick<Joining, "state" | "details" | "documents" | "files">): string[] => [
  ...(j.state === "ACCEPTED" ? DETAIL_KEYS.filter((k) => !j.details[k]).map((k) => DETAILS[k]) : []), // they move to the record on joining
  ...j.documents.filter((d) => d.required && !j.files.some((f) => f.documentId === d.id && f.review !== "AGAIN")).map((d) => d.name),
];

/** Nothing missing, unchecked or open, up to and on the first day. Later tasks don't count. As `ready` in listJoining, which also looks at the terms. */
export const readyToJoin = (j: Joining): boolean =>
  j.state === "ACCEPTED" && !j.hold && (j.check === "NOT_NEEDED" || j.check === "CLEAR") && !missingOf(j).length && !j.files.some((f) => f.review === "WAITING") && !j.tasks.some((t) => !t.done && t.days <= 0);

/** The viewer's own joining, with only what is theirs to know. */
export async function myJoining(v: Viewer) {
  const o = await prisma.offer.findFirst({
    where: { state: { in: ["ACCEPTED", "JOINED"] }, OR: [{ candidateId: v.userId }, ...(v.employeeId ? [{ employeeId: v.employeeId }] : [])] },
    orderBy: { createdAt: "desc" }, select: { id: true, employee: { select: { name: true } } },
  });
  const j = o && (await joiningOf(o));
  if (!j) return null;
  return { offerId: o.id, name: o.employee?.name ?? null, state: j.state, joinOn: j.joinOn, documents: j.documents, files: j.files, details: j.details, letter: j.letter, signedId: j.signedId };
}

export type MyJoining = NonNullable<Awaited<ReturnType<typeof myJoining>>>;

/** The terms that can't be used any more on the day they join: retired, or a manager who is leaving. Joined asks for these again. */
export async function staleTerms(o: Pick<Offer, "now">, joinOn: Day, db: Tx | typeof prisma = prisma): Promise<Field[]> {
  const retired = new Set((await db.orgItem.findMany({ where: { id: { in: ITEMS.flatMap(([k]) => o.now[k] ?? []) }, retiredOn: { not: null } }, select: { id: true } })).map((i) => i.id));
  const fields: Field[] = ITEMS.filter(([k]) => retired.has(o.now[k] ?? "")).map(([, kind]) => kind);
  const { managerId } = o.now;
  if (managerId && !(await db.employmentPeriod.count({ where: { employeeId: managerId, lastDay: null, joinedOn: { lte: new Date(joinOn) } } }))) fields.push("MANAGER");
  return fields;
}

/** People who left and may be this joiner: the same account, email or phone. `hidden`: how many more there are outside this viewer's places. */
export async function suggestRehire(v: Viewer, o: Offer, j: Joining): Promise<{ found: Person[]; hidden: number }> {
  const emails = [o.candidate.email, j.details.personalEmail].flatMap((e) => (e ? [e.toLowerCase()] : []));
  const phones = [o.candidate.profile?.phone, j.details.phone].flatMap((p) => { const d = p?.replace(/\D/g, "") ?? ""; return d.length >= 10 ? [d.slice(-10)] : []; });
  const rows = await prisma.$queryRaw<Person[]>`SELECT t.* FROM employees_as_of(${v.today}::date) t JOIN "Employee" e ON e."id" = t."id" LEFT JOIN "EmployeePrivate" p ON p."employeeId" = t."id"
    WHERE t."status" = 'left' AND (e."candidateId" = ${o.candidateId} OR e."userId" = ${o.candidateId} OR EXISTS (SELECT 1 FROM "Offer" x WHERE x."employeeId" = t."id" AND x."candidateId" = ${o.candidateId})
      OR lower(p."personalEmail") = ANY(${emails}) OR right(regexp_replace(p."phone", '\\D', '', 'g'), 10) = ANY(${phones}))
    ORDER BY t."name", t."id" LIMIT 10`;
  const found = rows.filter((p) => mayManage(v, p));
  return { found, hidden: rows.length - found.length };
}

/** The record with this number, for `joined` to judge. Not found and not allowed sound the same there. */
export const leaver = async (number: string): Promise<string> => (await prisma.employee.findFirst({ where: { number: { equals: number.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }, select: { id: true } }))?.id ?? "none";

export type JoiningQuery = { q: string; show: "due" | "letters"; page: number };
export type JoiningRow = {
  id: string; name: string; title: string; location: string; joinOn: Day; details: boolean; documents: number; toCheck: number; late: number; hold: boolean; stale: boolean; ready: boolean; letter: "none" | "sent" | "signed";
};
/**
 * "due": who accepted and hasn't joined yet, soonest first, with what is in the way. "letters": who joined, first those without a signed
 * appointment letter or with something late or to check. `counts` are for the same search.
 */
export async function listJoining(v: Viewer, x: JoiningQuery): Promise<{ rows: JoiningRow[]; total: number; counts: Record<JoiningQuery["show"], number> }> {
  const like = `%${x.q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const from = Prisma.sql`FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" JOIN "Joining" j ON j."offerId" = o."id" JOIN "OrgItem" l ON l."id" = v."locationId" LEFT JOIN "Employee" e ON e."id" = o."employeeId"
    WHERE ${offerWhere(v)} AND (v."name" ILIKE ${like} OR e."name" ILIKE ${like} OR v."title" ILIKE ${like})`;
  const due = x.show === "due";
  const [rows, sums] = await Promise.all([
    prisma.$queryRaw<JoiningRow[]>`SELECT r.*, r."clear" AND NOT (r."details" OR r."hold" OR r."stale") AND r."documents" + r."toCheck" = 0 AS ready FROM (SELECT o."id", COALESCE(e."name", v."name") AS name, v."title", l."name" AS location, j."joinOn"::text AS "joinOn",
        num_nulls(j."personalEmail", j."phone", j."birthDate", j."address", j."emergencyName", j."emergencyPhone") > 0 AS details,
        (SELECT count(*)::int FROM jsonb_array_elements(j."documents") a WHERE (a->>'required')::boolean
          AND NOT EXISTS (SELECT 1 FROM "OfferFile" f WHERE f."offerId" = o."id" AND f."kind" = 'DOCUMENT' AND f."documentId" = a->>'id' AND f."review" <> 'AGAIN')) AS documents,
        (SELECT count(*)::int FROM "OfferFile" f WHERE f."offerId" = o."id" AND f."review" = 'WAITING') AS "toCheck",
        (SELECT count(*)::int FROM "JoiningTask" k WHERE k."joiningId" = j."id" AND k."doneAt" IS NULL AND j."joinOn" + k."days" < ${v.today}::date) AS late,
        j."hold" IS NOT NULL AS hold,
        j."check" IN ('NOT_NEEDED', 'CLEAR') AND NOT EXISTS (SELECT 1 FROM "JoiningTask" k WHERE k."joiningId" = j."id" AND k."doneAt" IS NULL AND k."days" <= 0) AS clear,
        (EXISTS (SELECT 1 FROM "OrgItem" i WHERE i."id" IN (v."entityId", v."locationId", v."departmentId", v."gradeId", v."designationId", v."costCentreId") AND i."retiredOn" IS NOT NULL)
          OR (v."managerId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "EmploymentPeriod" p WHERE p."employeeId" = v."managerId" AND p."lastDay" IS NULL AND p."joinedOn" <= j."joinOn"))) AS stale,
        CASE WHEN j."signedId" IS NOT NULL THEN 'signed' WHEN j."letterId" IS NOT NULL THEN 'sent' ELSE 'none' END AS letter
      ${from} AND o."state" = ${due ? "ACCEPTED" : "JOINED"}) r
      ORDER BY ${due ? Prisma.sql`r."joinOn", r."id"` : Prisma.sql`(r."letter" = 'signed' AND r."late" = 0 AND r."toCheck" = 0), r."joinOn" DESC, r."id"`} LIMIT ${PAGE} OFFSET ${(x.page - 1) * PAGE}`,
    prisma.$queryRaw<{ state: OfferState; n: number }[]>`SELECT o."state", count(*)::int AS n ${from} AND o."state" IN ('ACCEPTED', 'JOINED') GROUP BY o."state"`,
  ]);
  const n = (s: OfferState) => sums.find((r) => r.state === s)?.n ?? 0;
  const counts = { due: n("ACCEPTED"), letters: n("JOINED") };
  return { rows, counts, total: counts[x.show] };
}

const FILE_LABEL: Record<string, string> = { LETTER: "Offer letter", SIGNED: "Signed offer letter", APPOINTMENT: "Appointment letter", APPOINTMENT_SIGNED: "Signed appointment letter" };
export type Papers = { offerId: string; title: string; joinOn: Day; acceptedAt: Date | null; signedAt: Date | null; files: { id: string; kind: string; label: string; at: Date }[] };
/** The letters and documents that go with an employee's record, latest joining first. For HR who manage them, and for themself (FR-B13). */
export async function filesOf(employeeId: string): Promise<Papers[]> {
  const offers = await prisma.offer.findMany({
    where: { employeeId }, orderBy: { createdAt: "desc" },
    select: { id: true, live: true, versions: { select: { number: true, title: true, letterId: true, signedId: true, answeredAt: true } }, joining: { select: { joinOn: true, documents: true, letterId: true, signedId: true, signedAt: true } },
      files: { where: { data: { not: null } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, kind: true, documentId: true, createdAt: true } } },
  });
  return offers.flatMap((o) => {
    const [v, j] = [o.versions.find((x) => x.number === o.live)!, o.joining];
    if (!j) return [];
    const shown = [v.letterId, v.signedId, j.letterId, j.signedId];
    const asked = new Map((j.documents as DocumentAsk[]).map((d) => [d.id, d.name]));
    const files = o.files.filter((f) => f.kind === "DOCUMENT" || shown.includes(f.id)).map((f) => ({ id: f.id, kind: f.kind, label: FILE_LABEL[f.kind] ?? asked.get(f.documentId ?? "") ?? "Document", at: f.createdAt }));
    return [{ offerId: o.id, title: v.title, joinOn: toDay(j.joinOn), acceptedAt: v.answeredAt, signedAt: j.signedAt, files }];
  });
}

/* ------------------------------ HR: before the first day ------------------------------ */

const joiningRow = async (tx: Tx, o: Offer, data: Prisma.JoiningUncheckedUpdateManyInput) => { if (!(await tx.joining.updateMany({ where: { offerId: o.id }, data })).count) throw new Refused(RELOAD); };

/** Kept beside the accepted offer, which stays as it was signed (FR-B8). Task dates count from it, so they move along. */
export async function moveDate(v: Viewer, id: string, revision: number, x: { joinOn: Day; reason: string }) {
  if (!isDay(x.joinOn) || x.joinOn > addDays(v.today, 730)) throw new Refused("Enter a real date for the joining date.");
  const moveReason = reasonFrom(x.reason, "Say why the date moves.");
  const o = await start(v, actor(v), id, revision, "prepare");
  await save(actor(v), o, "date", {}, (tx) => joiningRow(tx, o, { joinOn: new Date(x.joinOn), moveReason }), { to: x.joinOn });
}

export async function setCheck(v: Viewer, id: string, revision: number, x: { check: string; note: string }) {
  if (!Object.hasOwn(CHECKS, x.check)) throw new Refused("Choose where the background check stands from the list.");
  if (x.note.length > 1000) throw new Refused("Use up to 1,000 characters for the note.");
  const o = await start(v, actor(v), id, revision, "prepare");
  await save(actor(v), o, "check", {}, (tx) => joiningRow(tx, o, { check: x.check, checkNote: x.note.trim() || null }));
}

/** Null lifts it. */
export async function setHold(v: Viewer, id: string, revision: number, why: string | null) {
  const hold = why === null ? null : reasonFrom(why, "Say why joining is on hold.");
  const o = await start(v, actor(v), id, revision, "prepare");
  await save(actor(v), o, "hold", {}, (tx) => joiningRow(tx, o, { hold }), { what: hold ? "set" : "lifted" });
}

/** Accepts a document; with a reason, asks for it again. */
export async function review(v: Viewer, id: string, revision: number, fileId: string, why: string | null) {
  const reviewReason = why === null ? null : reasonFrom(why, "Say what is wrong with it. They read this.");
  const o = await start(v, actor(v), id, revision, "follow");
  await save(actor(v), o, "document", {}, async (tx) => {
    const { count } = await tx.offerFile.updateMany({ where: { id: fileId, offerId: o.id, kind: "DOCUMENT" }, data: { review: reviewReason ? "AGAIN" : "ACCEPTED", reviewReason } });
    if (!count) throw new Refused("They have just replaced this document. Reload the page.");
  }, { what: reviewReason ? "asked for again" : "accepted" });
}

/** Adds a task for this person, or changes one. */
export async function saveTask(v: Viewer, id: string, revision: number, taskId: string | null, x: TaskInput) {
  const o = await start(v, actor(v), id, revision, "follow");
  await save(actor(v), o, "task", {}, async (tx) => {
    const [data, joiningId] = [await taskFrom(tx, x), o.joining!.id];
    if (taskId === null) {
      if ((await tx.joiningTask.count({ where: { joiningId } })) >= MAX_TASKS) throw new Refused(`Keep it to ${MAX_TASKS} tasks.`);
      await tx.joiningTask.create({ data: { ...data, joiningId }, select: { id: true } });
    } else if (!(await tx.joiningTask.updateMany({ where: { id: taskId, joiningId }, data })).count) throw new Refused("That task is gone. Reload the page.");
  }, { what: taskId ? "changed" : "added" });
}

export async function removeTask(v: Viewer, id: string, revision: number, taskId: string) {
  const o = await start(v, actor(v), id, revision, "follow");
  await save(actor(v), o, "task", {}, async (tx) => {
    if (!(await tx.joiningTask.deleteMany({ where: { id: taskId, joiningId: o.joining!.id } })).count) throw new Refused("That task is gone. Reload the page.");
  }, { what: "removed" });
}

/* ------------------------------ Tasks, for whoever does them ------------------------------ */

/** `kind`: what to have ready, when the task is for a desk. */
export type MyTask = { id: string; task: string; kind: string | null; due: Day; done: boolean; name: string; role: string; location: string; joinOn: Day };
/** The viewer's own tasks for joiners, and nothing else about them (FR-B6). What they did stays for 30 days. Once someone has joined, their manager is today's. */
export async function myTasks(v: Viewer): Promise<MyTask[]> {
  if (!v.employeeId) return [];
  const desks = (await desksOf(v)).map((d) => d.id);
  return prisma.$queryRaw<MyTask[]>`SELECT k."id", k."name" AS task, a."name" AS kind, (j."joinOn" + k."days")::text AS due, k."doneAt" IS NOT NULL AS done, v."name", v."title" AS role, l."name" AS location, j."joinOn"::text AS "joinOn"
    FROM "JoiningTask" k JOIN "Joining" j ON j."id" = k."joiningId" JOIN "Offer" o ON o."id" = j."offerId" JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live" JOIN "OrgItem" l ON l."id" = v."locationId"
      LEFT JOIN employees_as_of(${v.today}::date) e ON e."id" = o."employeeId" LEFT JOIN "AssetKind" a ON a."id" = k."kindId"
    WHERE o."state" IN ('ACCEPTED', 'JOINED') AND (k."doneAt" IS NULL OR k."doneAt" > now() - interval '30 days')
      AND (k."ownerId" = ${v.employeeId} OR k."deskId" = ANY(${desks}) OR (k."owner" = 'MANAGER' AND CASE WHEN o."employeeId" IS NULL THEN v."managerId" ELSE e."managerId" END = ${v.employeeId}))
    ORDER BY done, due, k."id"`;
}

/** Done, or not after all: by whoever's task it is, and by HR for any of them. Pressing twice changes nothing. */
export async function tickTask(v: Viewer, taskId: string, done: boolean) {
  const t = isId(taskId) ? await prisma.joiningTask.findUnique({ where: { id: taskId }, select: { joining: { select: { offerId: true } } } }) : null;
  const o = t && (await findOffer(v, t.joining.offerId));
  if (!t || !((o && can("follow", o.state)) || (await myTasks(v)).some((x) => x.id === taskId))) throw new Refused("Task not found. Reload the page.");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.joiningTask.updateMany({ where: { id: taskId, doneAt: done ? null : { not: null } }, data: done ? { doneAt: new Date(), doneById: v.userId } : { doneAt: null, doneById: null } });
    if (count) await log(tx, v.userId, "task", t.joining.offerId, { what: done ? "done" : "opened again" });
  });
}

/* ------------------------------ The joiner ------------------------------ */

/** Their own offer, held until the write is over; refused when it isn't theirs or this is over. */
async function hold(tx: Tx, v: Viewer, offerId: string, action: Action) {
  const [o] = await tx.$queryRaw<{ state: OfferState; candidateId: string; employeeId: string | null }[]>`SELECT "state", "candidateId", "employeeId" FROM "Offer" WHERE "id" = ${offerId} FOR UPDATE`;
  const j = o && isTheirs(v, o) && can(action, o.state) && (await tx.joining.findUnique({ where: { offerId } }));
  return j || (() => { throw new Refused(RELOAD); })();
}

/** Saves what is filled in so far; empty ones can come later. */
export async function saveDetails(v: Viewer, offerId: string, x: Private) {
  if (x.birthDate !== null && !(isDay(x.birthDate) && x.birthDate > "1900" && x.birthDate < v.today)) throw new Refused("Enter your real date of birth.");
  await prisma.$transaction(async (tx) => {
    const j = await hold(tx, v, offerId, "prepare");
    const data = { ...Object.fromEntries(DETAIL_KEYS.map((k) => [k, x[k]])), birthDate: x.birthDate && new Date(x.birthDate) };
    await tx.joining.update({ where: { id: j.id }, data, select: { id: true } });
    await log(tx, v.userId, "details", offerId);
  });
}

const theirFile = async (tx: Tx, offerId: string, id: string) => {
  const f = await tx.offerFile.findFirst({ where: { id, offerId, kind: "DOCUMENT" }, select: { id: true, documentId: true, review: true } });
  if (!f) throw new Refused(RELOAD);
  if (f.review === "ACCEPTED") throw new Refused("HR has accepted this one, so it stays.");
  return f;
};

/** `replaces`: the file this one takes the place of. */
export async function addDocument(v: Viewer, offerId: string, askId: string, file: Checked, replaces?: string) {
  await prisma.$transaction(async (tx) => {
    const j = await hold(tx, v, offerId, "follow");
    if (!(j.documents as DocumentAsk[]).some((d) => d.id === askId)) throw new Refused(RELOAD);
    if (replaces) {
      const old = await theirFile(tx, offerId, replaces);
      if (old.documentId !== askId) throw new Refused(RELOAD);
      await tx.offerFile.delete({ where: { id: old.id }, select: { id: true } });
    }
    if ((await tx.offerFile.count({ where: { offerId, kind: "DOCUMENT" } })) >= MAX_FILES) throw new Refused(`You can send up to ${MAX_FILES} files. Remove one first.`);
    await putFile(tx, offerId, "DOCUMENT", file, v.userId, askId);
    await log(tx, v.userId, "document", offerId, { what: replaces ? "sent again" : "sent" });
  }, { timeout: 20_000 });
}

export async function removeDocument(v: Viewer, fileId: string) {
  await prisma.$transaction(async (tx) => {
    const f = isId(fileId) ? await tx.offerFile.findUnique({ where: { id: fileId }, select: { offerId: true } }) : null;
    if (!f) throw new Refused(RELOAD);
    await hold(tx, v, f.offerId, "follow");
    await tx.offerFile.delete({ where: { id: (await theirFile(tx, f.offerId, fileId)).id }, select: { id: true } });
    await log(tx, v.userId, "document", f.offerId, { what: "removed" });
  });
}

/* ------------------------------ The first day ------------------------------ */

export type FirstDay = { number: string; workEmail: string | null; rehireId?: string | null; /** New choices for staleTerms, and only for those. */ values?: Values };

/** They came: the employee, from the offer they accepted and what they told us, all of it or nothing (FR-B9, FR-B10). Returns the employee. */
export async function joined(v: Viewer, id: string, revision: number, x: FirstDay): Promise<string> {
  const [by, number] = [actor(v), x.number.trim()];
  const o = await start(v, by, id, revision, "join");
  if (!x.rehireId && !NUMBER_RULE.test(number)) throw new Refused(number ? "An employee number may use letters, digits, spaces and . _ / -" : "Enter an employee number.");
  return peopleWrite(async (tx) => {
    // Holds the offer's row, so all of what follows is still true when it is saved.
    if (!(await tx.offer.updateMany({ where: { id, revision }, data: { revision: { increment: 1 } } })).count) throw new Stale("Someone changed this offer while you had it open. Reload the page.");
    const j = await tx.joining.findUniqueOrThrow({ where: { offerId: id } });
    const joinedOn = toDay(j.joinOn);
    if (j.hold) throw new Refused("Joining is on hold. Lift the hold first.");
    if (joinedOn > v.today) throw new Refused(`They join on ${showDay(joinedOn)}. If they came earlier, move the date first.`);

    const values: Values = { ...Object.fromEntries(ITEMS.map(([k, kind]) => [kind, o.now[k]])), MANAGER: o.now.managerId, EMPLOYMENT_TYPE: o.now.employmentType };
    const stale = await staleTerms(o, joinedOn, tx);
    for (const [field, value] of Object.entries(x.values ?? {}) as [Field, string | null | undefined][]) {
      if (value === undefined) continue;
      if (!stale.includes(field)) throw new Refused(`${FIELD_LABEL[field]} is part of the offer they accepted. To change it, make a new version of the offer.`);
      values[field] = value;
    }
    const ask = stale.filter((f) => x.values?.[f] === undefined);
    if (ask.length) throw new Refused(`Choose again, because it can no longer be used: ${ask.map((f) => FIELD_LABEL[f].toLowerCase()).join(", ")}.`);
    if (!inScope(v.scope, { entityId: values.LEGAL_ENTITY ?? null, locationId: values.LOCATION ?? null })) throw new Refused("Choose a legal entity and a location you look after.");

    const [old] = await tx.employee.findMany({ where: { OR: [{ candidateId: o.candidateId }, { userId: o.candidateId }, { offers: { some: { candidateId: o.candidateId } } }], id: { not: x.rehireId ?? "" } }, select: { id: true }, take: 1 });
    if (old) {
      const [p] = await tx.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${v.today}::date) WHERE "id" = ${old.id}`;
      throw new Refused(p && mayManage(v, p) ? `This person worked here before, as ${p.number} · ${p.name}. Choose that record, so that they don't have two.` : "This person worked here before, outside the places you look after. Ask a Company Admin to record them as joined.");
    }
    let employeeId: string;
    if (x.rehireId) {
      const [was] = await tx.$queryRaw<(Person & { version: number })[]>`SELECT t.*, e."version" FROM employees_as_of(${v.today}::date) t JOIN "Employee" e ON e."id" = t."id" WHERE t."id" = ${x.rehireId}`;
      if (!was || was.status !== "left" || !mayManage(v, was)) throw new Refused("Choose someone who worked here before and has left, from the places you look after.");
      await rehireIn(tx, by, (employeeId = was.id), was.version, { joinedOn, values, employerId: o.now.employerId });
    } else employeeId = await addEmployeeIn(tx, by, { number, name: o.now.name, workEmail: x.workEmail, joinedOn, values, employerId: o.now.employerId });

    const told = DETAIL_KEYS.filter((k) => j[k] !== null).map((k) => [k, k === "birthDate" ? toDay(j.birthDate!) : j[k]]);
    if (told.length) await savePrivateIn(tx, by, employeeId, Object.fromEntries(told) as Partial<Private>);
    await tx.employee.updateMany({ where: { id: employeeId, candidateId: null }, data: { candidateId: o.candidateId } });
    await fillAbout(tx, by, employeeId, o.candidateId, o.driveId);
    await tx.offer.update({ where: { id }, data: { state: "JOINED", endedAt: new Date(), employeeId }, select: { id: true } });
    await tx.joining.update({ where: { id: j.id }, data: Object.fromEntries(DETAIL_KEYS.map((k) => [k, null])), select: { id: true } }); // on the record now, and only there
    await log(tx, by.id, "join", id, { version: o.live });
    return employeeId;
  });
}

/** They didn't come. No record is made and no number used; what they sent is deleted 30 days later (FR-B11, BR-8). */
export async function didNotJoin(v: Viewer, id: string, revision: number, why: string) {
  const o = await start(v, actor(v), id, revision, "join");
  const joinOn = toDay(o.joining!.joinOn);
  if (joinOn > v.today) throw new Refused(`They join on ${showDay(joinOn)}. If they told you they won't come, withdraw the offer.`);
  await save(actor(v), o, "no-show", { state: "NO_SHOW", endedAt: new Date(), endReason: reasonFrom(why, "Say why they did not join, as far as you know.") });
}

/* ------------------------------ The appointment letter ------------------------------ */

const SIGNED = "They have already signed their appointment letter.";

/** Gives them a letter to sign, uploaded or from a template with today's terms. One they haven't signed yet is replaced. */
export async function setAppointment(v: Viewer, id: string, revision: number, x: { file: Checked } | { templateId: string; typed: Typed }) {
  const o = await start(v, actor(v), id, revision, "appoint");
  let file: Checked;
  if ("file" in x) file = x.file;
  else if (o.now.employerId) throw new Refused(THEIR_LETTER);
  else {
    const p = await personOn(o.employeeId!, v.today), salary = await salaryOf(o);
    file = await recordLetter(x, p, v.today, `Appointment letter ${p.name}`, "OFFER", { "job title": o.now.title, ...(salary !== undefined && inLetter(salary)) });
  }
  await save(actor(v), o, "appointment", {}, async (tx) => {
    const letterId = await putFile(tx, o.id, "APPOINTMENT", file, v.userId);
    if (!(await tx.joining.updateMany({ where: { offerId: o.id, signedId: null }, data: { letterId } })).count) throw new Refused(SIGNED);
    await tx.offerFile.deleteMany({ where: { offerId: o.id, kind: "APPOINTMENT", id: { not: letterId } } });
  }, { what: "given" });
}

/** Signed on paper: the copy, marked as such for good. */
export async function recordAppointment(v: Viewer, id: string, revision: number, file: Checked) {
  const o = await start(v, actor(v), id, revision, "appoint");
  await save(actor(v), o, "appointment", {}, async (tx) => {
    const signedId = await putFile(tx, o.id, "APPOINTMENT_SIGNED", file, v.userId);
    if (!(await tx.joining.updateMany({ where: { offerId: o.id, signedId: null }, data: { signedId, signedAt: new Date(), recordedById: v.userId } })).count) throw new Refused(SIGNED);
  }, { what: "recorded as signed on paper" });
}

/** The employee signs the letter they were shown, with the account they are signed in with. */
export async function signAppointment(v: Viewer, offerId: string, letterId: string, x: Signature) {
  const o = isId(offerId) ? await prisma.offer.findUnique({ where: { id: offerId }, select: { state: true, candidateId: true, employeeId: true, joining: { select: { letterId: true, signedId: true, letter: true } } } }) : null;
  const j = o?.joining;
  if (!o || !j?.letter || j.letterId !== letterId || !isTheirs(v, o) || !can("appoint", o.state as OfferState)) throw new Refused(RELOAD);
  if (j.signedId) return; // pressed twice
  const p = await personOn(o.employeeId!, v.today);
  const company = await prisma.orgItem.findUniqueOrThrow({ where: { id: p.entityId! }, select: { name: true } });
  const s = await signLetter(v.userId, j.letter, x, { name: p.name, company: company.name, letter: "Appointment letter", file: `Signed appointment letter ${p.name}` });
  await prisma.$transaction(async (tx) => {
    const now = await hold(tx, v, offerId, "appoint");
    if (now.letterId !== letterId) throw new Refused(RELOAD);
    if (now.signedId) return;
    await s.same(tx);
    const signedId = await putFile(tx, offerId, "APPOINTMENT_SIGNED", s.copy, v.userId);
    await tx.joining.update({ where: { id: now.id }, data: { signedId, signedAt: new Date(), signedName: s.typedName, letterSha: s.sha256, passwordSetAt: s.passwordSetAt }, select: { id: true } });
    await log(tx, v.userId, "appointment", offerId, { what: "signed" });
  }, { timeout: 20_000 });
}
