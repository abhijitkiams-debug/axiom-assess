/** What an employee's page shows of them, and its form asks (employee-profile FR-2, FR-4). Pure, so that the browser may use it too. */
import type { Profile } from "../candidates/form";
import type { Day } from "./fields";

export const ABOUT = ["headline", "skills", "summary", "jobs", "education", "itSkills", "projects", "achievements", "languages"] as const satisfies (keyof Profile)[];
export type About = Pick<Profile, (typeof ABOUT)[number]> & { links?: string[] };
/** Of a job or a degree, what may be left empty here: a student's own profile has neither, and is copied. */
export const SPARE = ["level", "from"];
/** As the boxes of the form hold it: what is typed is text, also a year. */
export const forForm = (a: About): Record<string, unknown> => JSON.parse(JSON.stringify(a, (_, v) => (typeof v === "number" ? String(v) : v)));
export const LINKS = 5;
export const isLinkedIn = (url: string) => /(^|\.)linkedin\.com$/i.test(URL.canParse(url) ? new URL(url).hostname : "");

const count = (n: number, of: string) => (n ? `${n} ${of}${n === 1 ? "" : "s"}` : "");
/** "2 years 3 months". Under a month, the days. */
export function howLong(from: Day, to: Day): string {
  const [y, m, d] = from.split("-").map(Number), [Y, M, D] = to.split("-").map(Number), months = (Y - y) * 12 + M - m - (D < d ? 1 : 0);
  if (months < 1) return count(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000), "day") || "today";
  return [count(Math.floor(months / 12), "year"), count(months % 12, "month")].filter(Boolean).join(" ");
}

/** How complete a record is, in per cent. `missing`: papers they still owe; null where none are asked for, or this reader may not know. */
export function shareOf(x: { photo: boolean; about: About; details: boolean; missing: number | null }): number {
  const { about: a } = x, all = [x.photo, !!a.links?.some(isLinkedIn), !!a.skills?.length, !!a.education?.length, !!a.jobs?.length, x.details, ...(x.missing === null ? [] : [!x.missing])];
  return Math.round((100 * all.filter(Boolean).length) / all.length);
}
