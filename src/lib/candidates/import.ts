/**
 * Experienced people from a file, into one job or none yet (experienced-candidates FR-7). Kept sealed and dropped like the other uploads (people/import.ts), as a
 * kind of its own. There is nothing to match: the headings are known, or the file is turned away. Each row is read by what reads the form, so the rules can't differ.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import { BY_HAND, detailsFrom, refuseShut } from "../openings/apply";
import { otherJobs } from "../openings/closing";
import { holdOpening } from "../openings/openings";
import { allOpenings, openingsOf, reachesOpening } from "../openings/reach";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import type { Day } from "../people/fields";
import { isSensitive } from "../people/import-read";
import { open, seal } from "../secrets";
import type { SessionUser } from "../session";
import { readGrid, SheetError } from "../sheets";
import { already, tell, type Told } from "./already";
import { CONSENT, lastDayOf } from "./prospects";

export const MAX_PEOPLE = 500;
export const TEMPLATE = {
  columns: ["name", "email", "phone", "years of experience", "current company", "current title", "current city", "notice period (days)", "how they came", "link", "note"],
  example: ["Asha Rao", "asha@example.com", "+91 98765 43210", "6.5", "Your Company Pvt Ltd", "Accountant", "Pune", "30", "An agency", "linkedin.com/in/asha", ""],
};
/** Each field of the form, and the headings it goes by, without spaces or signs. */
const KNOWN = {
  name: "name fullname candidatename nameofthecandidate applicantname", email: "email emailid emailaddress mail mailid", phone: "phone phonenumber mobile mobilenumber mobileno contactnumber contactno phoneno contact",
  years: "yearsofexperience experience totalexperience totalyearsofexperience yearsofexp exp totalexp years", company: "currentcompany company currentemployer employer currcompanyname currentcompanyname",
  title: "currenttitle title designation currentdesignation currcompanydesignation jobtitle currentrole role", city: "currentcity city currentlocation location", noticeDays: "noticeperioddays noticeperiod notice noticedays",
  source: "howtheycame source cameby", link: "link linkedin linkedinurl profile profileurl profilelink", note: "note notes remarks comments comment",
};
type Column = keyof typeof KNOWN;
const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function columnsOf(headings: string[]): Partial<Record<Column, number>> {
  const plain = headings.map((h) => (isSensitive(h) ? "" : squash(h)));
  return Object.fromEntries(Object.entries(KNOWN).flatMap(([c, known]) => { const at = known.split(" ").map((k) => plain.indexOf(k)).find((i) => i >= 0); return at === undefined ? [] : [[c, at]]; }));
}
const hasRoll = (headings: string[]) => headings.some((h) => ["rollnumber", "rollno"].includes(squash(h)));
/** For the upload of students, which is told the same the other way round. */
export const looksExperienced = (headings: string[]) => { const c = columnsOf(headings); return !hasRoll(headings) &&[c.years, c.company, c.noticeDays].some((i) => i !== undefined); };

type Cells = Partial<Record<Column, string>>;
type State = { kind: "CANDIDATES"; name: string; openingId: string | null; source: string; agreedOn: Day; agreedAt: string; made?: number; left?: number; refused?: number };
const OVER = "This upload has moved on. Reload the page.";
const json = (x: unknown) => x as Prisma.InputJsonObject;
const log = (tx: Tx, actor: Actor, what: string, id: string, meta: object) => tx.auditLog.create({ data: { actorId: actor.id, action: `candidate.import.${what}`, entity: "import", entityId: id, meta: json(meta) } });
const ofFile = (why: string) => { throw new SheetError(why); };

/** Whoever may add one person there may add a file of them. */
export const mayAddTo = async (u: SessionUser, openingId: string | null, db?: Tx | typeof prisma) => (openingId ? reachesOpening(u, openingId, "MANAGE", db) : allOpenings(u, "MANAGE"));

/** The jobs to choose from, for a page that asked for Openings at Manage. */
export const jobsToAddTo = (u: SessionUser) => otherJobs("", openingsOf(u));

/** The caller asked mayAddTo. */
export async function startCandidates(actor: Actor & { today: Day }, file: File | Buffer, name: string, x: { openingId: string | null; source: string; agreed: boolean }): Promise<string> {
  if (!x.source) throw new Refused("Say how they came to you, such as an agency’s name.");
  if (!x.agreed) throw new Refused("Tick the box to confirm that everyone in the file agreed.");
  if (x.openingId) await prisma.$transaction(async (tx) => refuseShut(await holdOpening(tx, x.openingId!)));
  // The row that looks most like headings, among the first ones of each sheet.
  const { s, r, c } = (await readGrid(file, name, { maxRows: 5_000 })).flatMap((s) => s.rows.slice(0, 20).map((r) => ({ s, r, c: columnsOf(r.cells) }))).reduce((a, b) => (Object.keys(b.c).length > Object.keys(a.c).length ? b : a));
  if (hasRoll(r.cells)) ofFile("This is a file of students, as it has roll numbers. Upload it under Student.");
  if (c.name === undefined) ofFile("The file needs a column headed Name. Our template has every column.");
  if (c.email === undefined && c.phone === undefined) ofFile("The file needs a column headed Email or Phone. Our template has every column.");
  // Our own files have an apostrophe before a sign Excel would count with, such as the + of a phone (sheets.ts).
  const rows = s.rows.filter((x) => x.row > r.row).map((x) => ({ row: x.row, cells: Object.fromEntries(Object.entries(c).map(([k, i]) => [k, (x.cells[i] ?? "").replaceAll("\0", "").replace(/^'(?=[-+=@])/, "").trim()])) as Cells })).filter((x) => Object.values(x.cells).some(Boolean));
  if (!rows.length) ofFile("There are no people in this file.");
  if (rows.length > MAX_PEOPLE) ofFile(`Too many rows (maximum ${MAX_PEOPLE}). Split the file.`);
  const id = randomUUID(), state: State = { kind: "CANDIDATES", name: name.slice(0, 120), openingId: x.openingId, source: x.source, agreedOn: actor.today, agreedAt: new Date().toISOString() };
  await prisma.$transaction(async (tx) => {
    await tx.importBatch.create({ data: { id, status: "PREVIEW", file: Buffer.from(seal(rows, `import:${id}`)), state: json(state), createdById: actor.id }, select: { id: true } });
    await log(tx, actor, "start", id, { rows: rows.length, openingId: x.openingId });
  });
  return id;
}

/** Only for the one who uploaded it, and while they may still add people there. */
async function find(u: SessionUser, id: string, db: Tx | typeof prisma = prisma) {
  const b = isId(id) ? await db.importBatch.findUnique({ where: { id }, select: { id: true, status: true, state: true, file: true, createdById: true } }) : null, state = b?.state as unknown as State | undefined;
  return b && state?.kind === "CANDIDATES" && b.createdById === u.id && (await mayAddTo(u, state.openingId, db)) ? { ...b, state } : null;
}
export async function candidateImport(u: SessionUser, id: string) {
  const b = await find(u, id);
  if (!b) return null;
  const { name, openingId, made = 0, left = 0, refused = 0 } = b.state;
  const job = openingId ? await prisma.opening.findUnique({ where: { id: openingId }, select: { id: true, drive: { select: { title: true } } } }) : null;
  return { id, status: b.status as "PREVIEW" | "DONE", name, job: job && { id: job.id, title: job.drive.title }, made, left, refused };
}

const EMPTY = /^(-+|n\/?a|null|nil|none)$/i;
type Good = ReturnType<typeof detailsFrom> & { row: number };
const last10 = (s: string | null) => s?.replace(/\D/g, "").slice(-10) ?? "";

async function looked(u: SessionUser, id: string, db: Tx | typeof prisma = prisma) {
  const b = await find(u, id, db);
  if (!b?.file || b.status !== "PREVIEW") throw new Refused(OVER);
  const good: Good[] = [], bad: { row: number; name: string; why: string }[] = [], seen = new Map<string, number>();
  for (const { row, cells } of open<{ row: number; cells: Cells }[]>(Buffer.from(b.file).toString(), `import:${id}`)) {
    const f = new FormData();
    for (const [k, v] of Object.entries(cells)) if (!EMPTY.test(v)) f.set(k, v);
    if (!f.get("source")) f.set("source", b.state.source);
    try {
      const d = detailsFrom(f);
      // An agency may give its own phone for everybody, so that alone doesn't make two rows one person.
      const keys = [d.email && `e ${d.email.toLowerCase()}`, d.phone && `p ${last10(d.phone)} ${d.name.toLowerCase()}`].filter((k): k is string => !!k), twin = keys.map((k) => seen.get(k)).find((x) => x);
      if (twin) throw new Refused(`The same person as in row ${twin}.`);
      for (const k of keys) seen.set(k, row);
      good.push({ row, ...d });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      bad.push({ row, name: (cells.name ?? "").slice(0, 80), why: e.message });
    }
  }
  // On the same connection: while saving, a second one may be waiting for this very lock.
  const told = await tell(u, await already(good, db), db), of = new Map<number, Told[]>();
  for (const t of told) of.set(t.n, [...(of.get(t.n) ?? []), t]);
  const fresh = good.filter((_, i) => !of.has(i)), here = good.flatMap((g, i) => (of.has(i) ? [{ ...g, told: of.get(i)! }] : []));
  return { b, fresh, here, bad, digest: createHash("sha256").update(JSON.stringify([fresh, here, bad])).digest("hex") };
}
export async function previewCandidates(u: SessionUser, id: string) {
  const { fresh, here, bad, digest } = await looked(u, id);
  return { fresh, here, bad, digest };
}

/** Saves who is new, and of those who may be here the rows in `also`. All or nobody, and worked out again first. */
export const confirmCandidates = (u: SessionUser, actor: Actor, id: string, digest: string, also: number[]): Promise<void> => peopleWrite(async (tx) => {
  const { b, fresh, here, bad, digest: now } = await looked(u, id, tx);
  if (now !== digest) throw new Refused("Something has changed since this check. Look at it again, then save.");
  const { openingId, agreedOn, agreedAt } = b.state, ticked = here.filter((h) => also.includes(h.row)).map(({ told: _, ...g }) => g);
  const people = [...fresh, ...ticked].map(({ row: _, ...d }) => ({ ...d, id: randomUUID(), addedById: actor.id, consentAt: new Date(agreedAt) }));
  if (!people.length) throw new Refused("There is nobody new to add.");
  if (openingId) {
    refuseShut(await holdOpening(tx, openingId));
    await tx.application.createMany({ data: people.map((p) => ({ ...p, openingId, consentText: BY_HAND })) });
    await tx.opening.update({ where: { id: openingId }, data: { activeAt: new Date() }, select: { id: true } });
    await tx.auditLog.createMany({ data: people.map((p) => ({ actorId: actor.id, action: "application.create", entity: "application", entityId: p.id, meta: { openingId, byHand: true, importId: id } })) });
  } else {
    await tx.prospect.createMany({ data: people.map((p) => ({ ...p, consentText: CONSENT, deleteOn: lastDayOf(agreedOn) })) });
    await tx.auditLog.createMany({ data: people.map((p) => ({ actorId: actor.id, action: "prospect.create", entity: "prospect", entityId: p.id, meta: { importId: id } })) });
  }
  const done: State = { ...b.state, made: people.length, left: here.length - ticked.length, refused: bad.length };
  if (!(await tx.importBatch.updateMany({ where: { id, status: "PREVIEW" }, data: { status: "DONE", file: null, state: json(done) } })).count) throw new Refused(OVER);
  await log(tx, actor, "confirm", id, { people: people.length });
}, 60_000);

export const cancelCandidates = async (u: SessionUser, actor: Actor, id: string): Promise<void> => {
  if (!(await find(u, id))) throw new Refused(OVER);
  await prisma.$transaction(async (tx) => {
    if (!(await tx.importBatch.deleteMany({ where: { id, status: "PREVIEW" } })).count) throw new Refused(OVER);
    await log(tx, actor, "cancel", id, {});
  });
};
