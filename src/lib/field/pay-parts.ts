/**
 * The salary offered, in two sealed parts (field-hiring D7). A letter is made from `termsFor`; what stays apart is opened by `apartFor`, which only
 * pay.ts may use, after writing who opened it. A test holds both to it.
 */
import { prisma } from "../db";
import type { PayBlank } from "../offers/letter";
import type { Tx } from "../people/changes";
import { open, seal } from "../secrets";

/** Whole rupees a month. `pf`: null when there is none. */
export type Terms = { base: number; variable: number; pf: number | null };
/** What payroll needs and the letter never says: tax, and the agency's fee in percent. */
export type Apart = { tds: number | null; fee: number | null };

const forTerms = (versionId: string) => `offer-terms:${versionId}`, forApart = (versionId: string) => `offer-apart:${versionId}`;

export async function termsFor(versionId: string): Promise<Terms | null> {
  const p = await prisma.offerPay.findUnique({ where: { versionId }, select: { terms: true } });
  return p && open<Terms>(p.terms, forTerms(versionId));
}
export async function apartFor(versionId: string): Promise<Apart | null> {
  const p = await prisma.offerPay.findUnique({ where: { versionId }, select: { apart: true } });
  return p && open<Apart>(p.apart, forApart(versionId));
}

export async function storePay(tx: Tx, versionId: string, { base, variable, pf, tds, fee }: Terms & Apart): Promise<void> {
  const data = { terms: seal({ base, variable, pf }, forTerms(versionId)), apart: seal({ tds, fee }, forApart(versionId)), savedAt: new Date() };
  await tx.offerPay.upsert({ where: { versionId }, create: { versionId, ...data }, update: data, select: { versionId: true } });
}
/** A new version starts with the salary of the one before. */
export async function carryPay(tx: Tx, from: string, to: string): Promise<void> {
  const p = await tx.offerPay.findUnique({ where: { versionId: from } });
  if (p) await storePay(tx, to, { ...open<Terms>(p.terms, forTerms(from)), ...open<Apart>(p.apart, forApart(from)) });
}

const rupees = (n: number) => `Rs ${n.toLocaleString("en-IN")}`;
/** What a letter's blanks say. Empty while no salary is recorded, so the letter isn't made without it. */
export const inLetter = (t: Terms | null): Record<PayBlank, string | undefined> => ({ "base pay": t ? rupees(t.base) : undefined, "variable pay": t ? rupees(t.variable) : undefined, "provident fund": t ? (t.pf === null ? "none" : rupees(t.pf)) : undefined });
