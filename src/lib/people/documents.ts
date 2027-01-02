/**
 * Every document of a person in one list (employee-timeline, DESIGN sections 5 and 7), read from where each is kept. Who may ask for which version is decided before, by the page.
 * HR also adds documents from before Axiom here. They have no letter number, and can be taken off again; a letter Axiom made and HR released can't.
 */
import { randomUUID } from "node:crypto";
import { isId } from "../access";
import { prisma } from "../db";
import { theirs } from "../exit/exits";
import { lettersOf, roomFor, sealFor } from "../exit/letters";
import { probationOf } from "../exit/probation";
import { isOneOf } from "../exit/words";
import type { Papers } from "../field/papers";
import { why } from "../leave/entries";
import type { Checked } from "../offers/files";
import { filesOf } from "../offers/joining";
import { needKey } from "../offers/offers";
import { sealBytes } from "../secrets";
import { isUniqueViolation } from "../students";
import { companyZone, type Person, type Viewer } from "./access";
import { log, peopleWrite, Refused } from "./changes";
import { isDay, toDay, todayIn, type Day } from "./fields";
import { offRole } from "./ours";
import { PAPER_GROUPS, TO_BEGIN_WITH } from "./paper-list";

export const GROUPS = { identity: PAPER_GROUPS.identity, joining: "Offer and joining", background: PAPER_GROUPS.background, probation: "Probation", promotions: "Promotions", letters: "Letters", leaving: "Leaving", older: "Other" } as const;
export type Group = keyof typeof GROUPS;
/** What HR may add. */
export const WHAT = { OFFER: "Offer letter", APPOINTMENT: "Appointment letter", CONFIRMATION: "Letter confirming probation", PROMOTION: "Promotion letter", OTHER: "Something else" } as const;

export type Doc = { name: string; href: string };
export type Document = Doc & { id: string; group: Group; day: Day; number: string | null };
export type HrDocument = Document & { /** The person may open it. */ seen: boolean; can: ("release" | "remove" | "takeOff")[]; kind: string };

const GROUP_OF: Record<string, Group> = { OFFER: "joining", APPOINTMENT: "joining", CONFIRMATION: "probation", PROMOTION: "promotions", GENERAL: "letters", LEAVING: "leaving", OTHER: "older" };

/** Letters made here and documents that were added, with what the timeline needs to place them. */
export async function lettersFor(employeeId: string, version: "own" | "hr", zone: string) {
  return (await lettersOf(employeeId, version === "own")).map((f) => {
    // An exit's letters go out together, on its own page.
    const can: HrDocument["can"] = f.exitId ? [] : f.added ? [...(f.releasedAt ? [] : ["release" as const]), "takeOff"] : f.releasedAt ? [] : ["release", "remove"];
    return {
      id: f.id, name: f.name, href: `/api/employee-files/${f.id}`, group: GROUP_OF[f.purpose], day: f.datedOn ? toDay(f.datedOn) : todayIn(zone, f.createdAt), number: f.number, kind: f.purpose, can,
      seen: !!f.releasedAt && (!f.exit || f.exit.state === "CONFIRMED"),
      added: f.added, exitId: f.exitId, promotedOn: f.promotedOn && toDay(f.promotedOn), releasedOn: f.releasedAt && todayIn(zone, f.releasedAt),
    };
  });
}

/** In their groups, oldest first. `papers`: what the reader may know of their mandates' papers; the accepted ones are listed. */
export function documentsOf(employeeId: string, version: "own", papers?: Papers[]): Promise<Document[]>;
export function documentsOf(employeeId: string, version: "hr", papers?: Papers[]): Promise<HrDocument[]>;
export async function documentsOf(employeeId: string, version: "own" | "hr", papers: Papers[] = []): Promise<Document[] | HrDocument[]> {
  const zone = await companyZone();
  const [offers, letters] = await Promise.all([filesOf(employeeId), lettersFor(employeeId, version, zone)]);
  const given = { number: null, seen: true, can: [] };
  const all: HrDocument[] = [
    ...offers.flatMap((o) => o.files.map((f) => ({ ...given, id: f.id, name: f.label, href: `/api/offer-files/${f.id}`, group: "joining" as const, day: todayIn(zone, f.at), kind: f.kind }))),
    ...letters,
    ...papers.flatMap((p) => p.asks.flatMap((a) => a.papers.flatMap((x) => (x.id && x.state === "ACCEPTED" ? [{ ...given, id: x.id, name: x.name, href: `/api/papers/${x.id}`, group: a.id === "marksheet" ? ("background" as const) : TO_BEGIN_WITH.find((q) => q.id === a.id)?.group ?? ("older" as const), day: todayIn(zone, x.addedAt), kind: "PAPER" }] : [])))),
  ];
  const order = Object.keys(GROUPS);
  all.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return all.map(({ id, name, href, group, day, number, seen, can, kind }) => (version === "own" ? { id, name, href, group, day, number } : { id, name, href, group, day, number, seen, can, kind })) as Document[] | HrDocument[];
}

/** What somebody who works here should have from this time here, and hasn't. An agency's people get theirs from the agency. */
export async function missingFor(p: Person, docs: HrDocument[]): Promise<string[]> {
  if ((p.status !== "active" && p.status !== "notice") || (await offRole([p])).size) return [];
  const [last, probation] = await Promise.all([
    prisma.employmentPeriod.findFirst({ where: { employeeId: p.id, joinedOn: { lt: p.joinedOn } }, orderBy: { joinedOn: "desc" }, select: { lastDay: true } }),
    probationOf(p.id),
  ]);
  const since = last?.lastDay ? toDay(last.lastDay) : "", has = (...kinds: string[]) => docs.some((d) => kinds.includes(d.kind) && d.day > since);
  return [
    ...(has("OFFER", "LETTER", "SIGNED") ? [] : ["offer letter"]),
    ...(has("APPOINTMENT", "APPOINTMENT_SIGNED") ? [] : ["appointment letter"]),
    ...(probation?.decision !== "CONFIRMED" || has("CONFIRMATION") ? [] : ["confirmation letter"]),
  ];
}

/** A document from before Axiom, or from elsewhere. Its file was checked on the way in (readUpload). */
export async function addDocument(v: Viewer, employeeId: string, x: { what: string; day: Day; name: string; seen: boolean; file: Checked }): Promise<string> {
  if (!(await theirs(v, employeeId))) throw new Refused("Employee not found.");
  if (!isOneOf(WHAT, x.what)) throw new Refused("Choose what it is.");
  if (!isDay(x.day) || x.day < "1950-01-01" || x.day > v.today) throw new Refused("Enter the day on the document. It can’t be in the future.");
  const typed = x.name.replace(/[\p{Cc}/\\]/gu, "").trim();
  if (x.what === "OTHER" && (!typed || typed.length > 80)) throw new Refused("Give it a name of up to 80 characters.");
  needKey();
  const id = randomUUID(), { bytes, type, size, sha256 } = x.file, name = `${x.what === "OTHER" ? typed : WHAT[x.what]}.${type}`, datedOn = new Date(x.day);
  const same = async () => {
    const one = await prisma.employeeFile.findFirst({ where: { employeeId, sha256, added: true }, select: { name: true } });
    if (one) throw new Refused(`“${one.name}” is this same file. It is here already.`);
  };
  await same();
  try {
    await peopleWrite(async (tx) => {
      await roomFor(tx, employeeId);
      await tx.employeeFile.create({ data: { id, employeeId, purpose: x.what, added: true, datedOn, name, type, size, sha256, data: new Uint8Array(sealBytes(bytes, sealFor(id))), createdById: v.userId, releasedAt: x.seen ? new Date() : null }, select: { id: true } });
      await log(tx, { id: v.userId, today: v.today }, "document.add", employeeId, { file: id, name, day: x.day, seen: x.seen });
    });
  } catch (e) {
    if (isUniqueViolation(e)) await same();
    throw e;
  }
  return id;
}

/** Takes an added document off the record, even one the person has seen: the wrong person's letter must be able to go (FR-D5). The log keeps its name, its day and why. */
export async function takeOff(v: Viewer, fileId: string, reason: string): Promise<void> {
  const gone = () => new Refused("That document was not found. Reload the page.");
  const f = isId(fileId) ? await prisma.employeeFile.findUnique({ where: { id: fileId }, select: { employeeId: true, name: true, added: true, datedOn: true } }) : null;
  if (!f || !(await theirs(v, f.employeeId))) throw gone();
  if (!f.added) throw new Refused("A letter that Axiom made can’t be taken back once it is released.");
  const said = why(reason, "Say why it goes. It stays in the log.");
  await peopleWrite(async (tx) => {
    if (!(await tx.employeeFile.deleteMany({ where: { id: fileId, added: true } })).count) throw gone();
    await log(tx, { id: v.userId, today: v.today }, "document.off", f.employeeId, { file: fileId, name: f.name, day: toDay(f.datedOn!), why: said });
  });
}
