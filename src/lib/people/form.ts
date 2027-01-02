/** Reading an employee form. Anything wrong is Refused, whose message goes back to the person saving. */
import { z } from "zod";
import { noAadhaar } from "../field/identity";
import { Refused, type Private } from "./changes";
import { isDay, type Day } from "./fields";
import { MORE, type More, type MoreKey } from "./more-details";

export const refuse = (why: string): never => { throw new Refused(why); };
export const text = (f: FormData, k: string, max: number) => {
  const v = f.get(k);
  const s = typeof v === "string" ? v.trim() : "";
  return s.length > max ? refuse(`That is too long. Use at most ${max} characters.`) : s;
};
export const need = (f: FormData, k: string, max: number, ask: string) => text(f, k, max) || refuse(ask);
export const optionalDay = (f: FormData, k: string, what: string): Day | null => {
  const s = text(f, k, 40);
  return !s ? null : isDay(s) ? s : refuse(`Enter ${what} as a real date.`);
};
export const day = (f: FormData, k: string, what: string): Day => optionalDay(f, k, what) ?? refuse(`Enter ${what}.`);
export const email = (f: FormData, k: string) => {
  const s = text(f, k, 200);
  return !s ? null : z.string().email().safeParse(s).success ? s : refuse("Enter a valid email address.");
};
export const version = (f: FormData) => Number(text(f, "version", 9)) || 0;

/** The private details people keep up to date themselves (AC-B7). */
export const contact = (f: FormData): Omit<Private, "birthDate"> => {
  const x = {
    personalEmail: email(f, "personalEmail"), phone: text(f, "phone", 40) || null, address: text(f, "address", 500) || null,
    emergencyName: text(f, "emergencyName", 120) || null, emergencyPhone: text(f, "emergencyPhone", 40) || null,
  };
  noAadhaar(x.address, x.emergencyName, x.personalEmail, ...[x.phone, x.emergencyPhone].filter((s) => s && !MOBILE.test(s.replace(/\D/g, ""))));
  return x;
};
/** An Indian mobile with its country code but no plus: twelve digits as well, and one in ten passes for an Aadhaar number. */
const MOBILE = /^91[6-9]\d{9}$/;
/** The further ones that are switched on; an empty one is taken out. */
export const moreFrom = (f: FormData, on: MoreKey[]): More => Object.fromEntries(on.map((k) => {
  const { label, choices } = MORE[k] as { label: string; choices?: readonly string[] }, s = text(f, `more.${k}`, 200);
  if (s && choices && !choices.includes(s)) refuse(`Choose ${label.toLowerCase()} from the list.`);
  noAadhaar(s);
  return [k, s];
}));
