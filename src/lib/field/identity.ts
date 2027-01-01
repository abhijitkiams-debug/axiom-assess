/** PAN and Aadhaar numbers: what they look like, and what is never kept (field-hiring D9, AC-7). */
import { Refused } from "../people/changes";

/** Of a person, whose fourth letter is always P. */
export const PAN = /^[A-Z]{3}P[A-Z]\d{4}[A-Z]$/;

// Verhoeff's check digit, which every Aadhaar number carries.
const D = ["0123456789", "1234067895", "2340178956", "3401289567", "4012395678", "5987604321", "6598710432", "7659821043", "8765932104", "9876543210"];
const P = ["0123456789", "1576283094", "5803796142", "8916043527", "9453126870", "4286573901", "2793806415", "7046913258"];
const checks = (n: string) => [...n].reverse().reduce((c, x, i) => Number(D[c][Number(P[i % 8][Number(x)])]), 0) === 0;

/** Twelve digits that pass the check, together or in groups. After a plus sign it is a phone number. */
export function hasAadhaar(text: string): boolean {
  for (const [run, plus] of [...text.matchAll(/(\+?)\d+(?:[ \u00a0./–-]{1,3}\d+)*/g)].map((m) => [m[0], m[1]])) {
    if (plus) continue;
    const groups = run.split(/\D+/);
    for (let from = 0; from < groups.length; from++) for (let n = "", to = from; to < groups.length && n.length < 12; to++) {
      n += groups[to];
      if (n.length === 12 && n[0] > "1" && checks(n)) return true;
    }
  }
  return false;
}
/** Refuses to save words with somebody's whole number in them. */
export function noAadhaar(...texts: (string | null | undefined)[]): void {
  if (texts.some((t) => t && hasAadhaar(t))) throw new Refused("This looks like a whole Aadhaar number. Axiom never keeps one: leave it out, or give the last four digits only.");
}
