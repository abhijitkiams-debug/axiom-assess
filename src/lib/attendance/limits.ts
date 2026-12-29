/** The hours HR is warned at (time-and-exit FR-C10, SPEC section 9). Pure. */
import { addDays, toDay, type Day } from "../people/fields";
import { hours } from "./day";

const WEEK_MOST = 48 * 60;
export const QUARTER_MOST = 144 * 60; // of approved overtime

/** The Monday of its week. */
export const weekOf = (day: Day): Day => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
export function quarterOf(day: Day): { from: Day; to: Day } {
  const d = new Date(day), start = Math.floor(d.getUTCMonth() / 3) * 3;
  return { from: toDay(new Date(Date.UTC(d.getUTCFullYear(), start, 1))), to: toDay(new Date(Date.UTC(d.getUTCFullYear(), start + 3, 0))) };
}

/** What is too much about someone's week, from its days as they were or as they are planned. `present`: anything but 0 if they came, also without an Out. */
export function strain(week: { minutes: number | null; present: number }[]): string[] {
  const all = week.reduce((sum, d) => sum + (d.minutes ?? 0), 0);
  return [...(all > WEEK_MOST ? [`${hours(all)} in the week`] : []), ...(week.length === 7 && week.every((d) => d.present || d.minutes) ? ["No day of rest"] : [])];
}
