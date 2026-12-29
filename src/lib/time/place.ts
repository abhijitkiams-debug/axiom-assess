/** The working days of a place: its holidays, and the week most of the company works. */
import { prisma } from "../db";
import { toDay, type Day } from "../people/fields";
import { calendar, OFFICE_WEEK, type DayKind } from "./calendar";

export async function placeDays(locationId: string | null, from: Day, to: Day): Promise<DayKind[]> {
  const [week, holidays] = await Promise.all([
    prisma.workPattern.findFirst({ where: { forAll: true }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { startsOn: true, days: true } }),
    prisma.holiday.findMany({ where: { locationId: locationId ?? "", optional: false, day: { gte: new Date(from), lte: new Date(to) } }, select: { day: true, name: true } }),
  ]);
  const names = new Map(holidays.map((h) => [toDay(h.day), h.name])), pattern = week ? { startsOn: toDay(week.startsOn), days: week.days } : OFFICE_WEEK;
  return calendar(() => pattern, (d) => names.get(d), from, to);
}
