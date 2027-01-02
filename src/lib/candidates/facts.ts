/** What one asks somebody with experience (experienced-candidates FR-4). All of it may be unknown. Typed into a form or found in a file, it is read here. */
import type { Prisma } from "@prisma/client";
import { refuse, text } from "../people/form";

export type Facts = { years: number | null; company: string | null; title: string | null; city: string | null; noticeDays: number | null };

/** “6”, “6.5 yrs”, “5 Year(s) 6 Month(s)” or “8 months”, to one decimal. */
function yearsFrom(s: string): number | null {
  if (!s) return null;
  const said = s.replaceAll("(s)", "s"), plain = /^(\d{1,2}(?:\.\d+)?)\s*\+?\s*(?:y|yrs?|years?)?\.?$/i.exec(said);
  const m = plain ?? /^(?:(\d{1,2}(?:\.\d+)?)\s*(?:y|yrs?|years?)[\s,]*)?(\d{1,2})\s*(?:m|mos?|months?)\.?$/i.exec(said);
  const years = m ? Math.round((Number(m[1] ?? 0) + Number(m[2] ?? 0) / 12) * 10) / 10 : NaN;
  return years <= 60 && !(m?.[1] && Number(m[2] ?? 0) > 11) ? years : refuse("Enter the years of experience as a number from 0 to 60, such as 6.5.");
}

/** “30”, “30 days”, “2 months” or “Immediate”. */
function noticeFrom(s: string): number | null {
  if (!s) return null;
  if (/^immediate(ly)?$/i.test(s)) return 0;
  const m = /^(\d{1,3})\s*(d|days?|w|weeks?|m|months?)?$/i.exec(s), unit = m?.[2]?.[0].toLowerCase();
  const days = m ? Number(m[1]) * (unit === "m" ? 30 : unit === "w" ? 7 : 1) : NaN;
  return days <= 365 ? days : refuse("Enter the notice period in days, from 0 to 365.");
}

const words = (f: FormData, k: string) => text(f, k, 120).replace(/\s+/g, " ") || null;
export const factsFrom = (f: FormData): Facts => ({ years: yearsFrom(text(f, "years", 40)), company: words(f, "company"), title: words(f, "title"), city: words(f, "city"), noticeDays: noticeFrom(text(f, "noticeDays", 40)) });

/** As kept on an application or a waiting person. */
export const factsOf = (x: Omit<Facts, "years"> & { years: Prisma.Decimal | null }): Facts => ({ years: x.years === null ? null : Number(x.years), company: x.company, title: x.title, city: x.city, noticeDays: x.noticeDays });
/** When the person's details go but the row stays. */
export const NO_FACTS = { years: null, company: null, title: null, city: null, noticeDays: null } satisfies Facts;

export const showYears = (n: number | null) => (n === null ? null : n === 0 ? "No experience" : `${n} ${n === 1 ? "year" : "years"}`);
export const showNotice = (n: number | null) => (n === null ? null : n === 0 ? "Can join at once" : `${n} ${n === 1 ? "day" : "days"}`);
