/** What is checked of a paper and its numbers, whoever keeps them: a mandate (lib/field/papers) or an employee's record (lib/people/papers). Who may is theirs to say. */
import { companyId, prisma } from "../db";
import { PAN } from "../field/identity";
import { checked, MAX_FILE_BYTES, type Checked } from "../offers/files";
import { rateLimit } from "../ratelimit";
import { keyedPrint } from "../secrets";
import { Refused, type Tx } from "./changes";
import { isDay, type Day } from "./fields";
import { cleanJpeg, PAPER_PICTURE } from "./photo-clean";

/** As it is kept: a picture keeps nothing but the picture. Phones make each into a JPEG before sending. */
export function readable(f: Checked): Checked | { error: string } {
  if (f.type === "pdf") return f.size > MAX_FILE_BYTES ? { error: "The file is too large. The limit is 5 MB." } : f;
  const clean = f.type === "jpg" ? cleanJpeg(f.bytes, PAPER_PICTURE) : null;
  return clean ? checked(clean, "jpg", f.name) : { error: "This picture can’t be used. Take it again, or choose another." };
}

export type Dates = { issuedOn?: Day | null; expiresOn?: Day | null };
/** Those with an end, and of these the one that also says when it was issued. */
export function datesOf(askId: string, x: Dates, today: Day) {
  const day = (d: Day | null | undefined, what: string) => { if (!d) throw new Refused(`Enter the day it ${what}.`); if (!isDay(d)) throw new Refused("Enter a real date."); return d; };
  if (!["police", "licence", "passport"].includes(askId)) return {};
  const expiresOn = day(x.expiresOn, "expires"), issuedOn = askId === "police" ? day(x.issuedOn, "was issued") : null;
  if (issuedOn && issuedOn > today) throw new Refused("The day it was issued can’t be in the future.");
  if (issuedOn && expiresOn <= issuedOn) throw new Refused("It has to expire after the day it was issued.");
  if (expiresOn < today) throw new Refused("This has expired already. Send a valid one.");
  return { expiresOn: new Date(expiresOn), issuedOn: issuedOn && new Date(issuedOn) };
}

/* The two numbers */

export type Numbers = { pan?: string; last4?: string };
export type Holders = { applications: string[]; employees: string[] };
export class SamePan extends Refused {
  constructor(readonly others: Holders) { super("This PAN is already known for someone else. HR will look at this with you."); }
}
/** Whoever tries out somebody's PAN learns no name, and not for long. */
export async function mayTry(userId: string, x: Numbers) {
  if (x.pan?.trim() && !(await rateLimit(`field-pan:${userId}`, 20, 60 * 60_000))) throw new Refused("Too many tries in an hour. Try again later.");
}
export function checkLast4(last4: string | undefined) {
  if (last4 && !/^\d{4}$/.test(last4)) throw new Refused("Enter the last four digits of the Aadhaar number, and only those.");
}
/** Checked, and nobody else's here. Returns its fingerprint. `self`: this person's own accounts and rows, which don't count. */
export async function panPrintFrom(tx: Tx, pan: string, self: { accounts: string[]; applicationId?: string; employeeId?: string }): Promise<string> {
  if (!PAN.test(pan)) throw new Refused("Enter the PAN as it is on the card, such as ABCPE1234F.");
  const panPrint = keyedPrint(pan, `field-pan ${companyId()}`), { accounts } = self;
  const applications = await tx.fieldIdentity.findMany({ where: { panPrint, application: { OR: [{ userId: null }, { userId: { notIn: accounts } }] }, applicationId: { not: self.applicationId ?? "" } }, select: { applicationId: true } });
  const employees = (await tx.employeeIdentity.findMany({ where: { panPrint, employeeId: { not: self.employeeId ?? "" } }, select: { employeeId: true, employee: { select: { userId: true, candidateId: true, offers: { where: { candidateId: { in: accounts } }, select: { id: true }, take: 1 } } } } }))
    .filter(({ employee: e }) => !e.offers.length && ![e.userId, e.candidateId].some((a) => a && accounts.includes(a)));
  if (applications.length + employees.length) throw new SamePan({ applications: applications.map((o) => o.applicationId), employees: employees.map((o) => o.employeeId) });
  return panPrint;
}

/** Whose PAN was tried last, by its log line, until theirs is settled: by the yes, or by a PAN that was kept. Null when nothing is open. */
export async function triedLast(entityId: string, lines: { same: string; yes: string; number: string }): Promise<Holders | null> {
  const [last, saved] = await Promise.all([
    prisma.auditLog.findFirst({ where: { entityId, action: lines.same }, orderBy: { createdAt: "desc" }, select: { createdAt: true, meta: true } }),
    prisma.auditLog.findFirst({ where: { entityId, OR: [{ action: lines.yes }, { action: lines.number, meta: { path: ["pan"], equals: true } }] }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  if (!last || (saved && saved.createdAt > last.createdAt)) return null;
  const { others = [], employees = [] } = last.meta as { others?: string[]; employees?: string[] };
  return { applications: others, employees };
}
