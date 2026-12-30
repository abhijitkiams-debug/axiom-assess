/** When something on the dashboard is late (hr-home FR-B1). Pure: the caller brings the working days of the place it belongs to. */
import type { Day } from "../people/fields";
import { daysBetween, type DayKind } from "../time/calendar";

/** Working days past the limit; 0 is not late. Asked on Wednesday with two days to answer: due on Friday, late on Monday. */
export const lateBy = (days: DayKind[], since: Day, limit: number, today: Day): number =>
  Math.max(0, days.filter((d) => d.work > 0 && d.day > since && d.day <= today).length - limit);

/** Days past a fixed date; 0 is not late. */
export const pastBy = (date: Day, today: Day): number => Math.max(0, daysBetween(date, today));

/** Is this date here within so many working days, or already past? */
export const soonBy = (days: DayKind[], date: Day, limit: number, today: Day): boolean =>
  days.filter((d) => d.work > 0 && d.day > today && d.day <= date).length <= limit;
