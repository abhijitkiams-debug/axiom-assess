/** The salary offered to someone in a mandate (field-hiring FR-A9): HR records it beside the offer, and every reading of it is written down first (D8). */
import { prisma } from "../db";
import { findOffer } from "../offers/access";
import { isTheirs, log, needKey, prepare, remake, save, start, inputOf } from "../offers/offers";
import { yours } from "../openings/referrals";
import type { Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { apartFor, storePay, termsFor, type Apart, type Terms } from "./pay-parts";

export type Pay = Terms & Apart;

const MOST = 99_999_999;
const rupees = (n: unknown, least: number, what: string) => { if (!Number.isInteger(n) || (n as number) < least || (n as number) > MOST) throw new Refused(`Enter ${what} in whole rupees a month, such as 18500.`); };

/** The letter is made again from a template with it. Approved, it stands: only an offer approved without one can still be given it. */
export async function savePay(v: Viewer, offerId: string, revision: number, x: Pay): Promise<void> {
  needKey();
  rupees(x.base, 1, "the base pay");
  rupees(x.variable, 0, "the variable pay, or 0,");
  if (x.pf !== null) rupees(x.pf, 1, "the provident fund");
  if (x.tds !== null) rupees(x.tds, 0, "the TDS");
  if (x.fee !== null && !(typeof x.fee === "number" && x.fee >= 0 && x.fee <= 100 && Number(x.fee.toFixed(2)) === x.fee)) throw new Refused("Enter the agency's fee as a percentage from 0 to 100, such as 8.33.");
  const by = { id: v.userId, today: v.today }, o = await start(v, by, offerId, revision, "pay"), { approvedAt, pay } = o.now;
  if (!o.drive?.opening?.mandate) throw new Refused("Only an offer in a mandate has its salary recorded here.");
  if (approvedAt) {
    if (pay && pay.savedAt <= approvedAt) throw new Refused("This salary was approved. Make a new version of the offer to change it.");
    return void (await save(by, o, "pay", {}, (tx) => storePay(tx, o.now.id, x)));
  }
  const p = await prepare(v, by, inputOf(o), o.now, x);
  await save(by, o, "pay", {}, async (tx) => {
    await storePay(tx, o.now.id, x);
    await remake(tx, by, o, p);
  });
}

/** For someone who may see the offer, and never for the person it is made to. Null: there is none, or it isn't theirs to read. */
export async function readPay(v: Viewer, offerId: string, versionId: string): Promise<Pay | null> {
  const o = await findOffer(v, offerId), version = o?.versions.find((x) => x.id === versionId);
  if (!o || !version?.pay || isTheirs(v, o)) return null;
  if ((await yours(v.userId, { users: [o.candidateId] })).some((x) => x.own)) return null; // theirs under another account
  await prisma.$transaction((tx) => log(tx, v.userId, "pay-open", o.id, { version: version.number }));
  const [terms, apart] = await Promise.all([termsFor(versionId), apartFor(versionId)]);
  return terms && apart && { ...terms, ...apart };
}
