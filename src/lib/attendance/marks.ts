/**
 * Marking In and Out (time-and-exit FR-C2 to FR-C4). Each mark has a key made on the phone, so one that is sent twice counts once. A mark is
 * never changed; what is wrong with it is put right by a correction (fixes.ts).
 */
import { z } from "zod";
import { prisma } from "../db";
import { leaveWrite } from "../leave/entries";
import { companyZone, type Viewer } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, type Day } from "../people/fields";
import { timelines } from "../time/timeline";
import { byDay, clock, nextWay, wallClock, type MarkAt, type ShiftOf } from "./day";
import { daysOf, type DayRow } from "./days";

const [AHEAD, OLD, KEEP_PLACE] = [5 * 60_000, 7 * 86_400_000, 90 * 86_400_000];
const MOST = 40; // within a day either way: marks can't be taken back, so nobody may send them by the thousand
export const LOOK_BACK = 31; // days shown to people as missing

export const MarkInput = z.object({
  who: z.string().min(1).max(64), // whose phone it was pressed on: whoever signs in there next sends nothing for them
  key: z.string().regex(/^[\w-]{8,64}$/), // never one of a device's file, which has colons
  way: z.enum(["IN", "OUT"]),
  waitedSince: z.string().datetime().nullable(), // the phone's own time, when there was no signal
  place: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().min(0).max(1e7) }).nullable(),
});
export type MarkInput = z.infer<typeof MarkInput>;

const SAID = { IN: "In", OUT: "Out" } as const;
const dayFor = (m: MarkAt, shiftOn: (day: Day) => ShiftOf | null): Day => [...byDay([m], shiftOn).keys()][0];

/** Metres between two points, along the ground. */
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** The site a phone is at. What the phone isn't sure of counts for the person, up to the site's own distance. */
const siteAt = (p: { lat: number; lng: number; accuracy: number }, sites: { id: string; lat: number; lng: number; metres: number }[]) =>
  sites.map((s) => ({ ...s, away: metres(p, s) })).filter((s) => s.away - Math.min(p.accuracy, s.metres) <= s.metres).sort((a, b) => a.away - b.away)[0];

/** The viewer's own mark. `again`: it was here already. */
export async function mark(v: Viewer, input: MarkInput, now = new Date()): Promise<{ again: boolean }> {
  const read = MarkInput.safeParse(input);
  if (!read.success) throw new Refused("That couldn’t be read. Reload the page and try again.");
  const x = read.data, id = v.employeeId;
  if (!id || x.who !== id) throw new Refused("This was marked by someone else on this phone. They have to sign in to send it.");
  if (await prisma.mark.findUnique({ where: { employeeId_key: { employeeId: id, key: x.key } }, select: { id: true } })) return { again: true };
  const pressed = x.waitedSince ? new Date(x.waitedSince) : now, at = pressed < now ? pressed : now;
  if (+pressed > +now + AHEAD) throw new Refused("This phone’s clock is ahead. Set it to the right time, and ask to correct this day.");
  if (+at < +now - OLD) throw new Refused("This mark is too old to send. Ask to correct that day instead.");
  const [zone, { people }, sites] = await Promise.all([companyZone(), timelines(prisma, [id], v.today), prisma.site.findMany()]);
  const p = people.get(id)!, clockAt = wallClock(zone), shiftOn = (day: Day) => p.marksBy(day)?.shift ?? null;
  const day = dayFor({ at: clockAt(at), way: x.way }, shiftOn), rule = p.marksBy(day);
  if (!rule || rule.way === "FILE" || !p.here(day)) throw new Refused(rule?.way === "FILE" ? "You don’t mark here: your attendance comes from a device." : "You don’t mark attendance on that day.");
  const point = rule.way === "PLACE" ? x.place : null, site = point && siteAt(point, sites);
  const place = rule.way !== "PLACE" ? null : !point ? "MISSING" : site ? "SITE" : sites.length ? "OUTSIDE" : "KEPT";
  // Held for this person only, so a thousand people at half past nine don't wait for each other.
  return leaveWrite([id], async (tx) => {
    const near = await tx.mark.findMany({ where: { employeeId: id, OR: [{ key: x.key }, { at: { gte: new Date(+now - 2 * 86_400_000) } }] }, select: { key: true, at: true, way: true } });
    if (near.some((m) => m.key === x.key)) return { again: true };
    if ((await tx.mark.count({ where: { employeeId: id, source: "APP", at: { gte: new Date(+at - 86_400_000), lte: new Date(+at + 86_400_000) } } })) >= MOST) throw new Refused("You marked too many times around then. Ask to correct that day instead.");
    const last = near.reduce<(typeof near)[number] | null>((a, m) => (!a || m.at >= a.at ? m : a), null);
    if (!x.waitedSince && last?.way === x.way && dayFor({ at: clockAt(last.at), way: x.way }, shiftOn) === day) throw new Refused(`You already marked ${SAID[x.way]} at ${clock(clockAt(last.at))}. Reload the page.`);
    await tx.mark.create({
      data: { employeeId: id, at, receivedAt: now, way: x.way, source: "APP", place, key: x.key, ...(point && { point: { create: { lat: point.lat, lng: point.lng, accuracy: Math.round(point.accuracy), siteId: site?.id ?? null, createdAt: at } } }) },
      select: { id: true },
    });
    return { again: false };
  });
}

/** Where people were goes after 90 days; whether it was a site stays with the mark (D10). */
export const purgePlaces = (now = new Date()) => prisma.markPlace.deleteMany({ where: { createdAt: { lt: new Date(+now - KEEP_PLACE) } } });

/** One's own page. Null for whoever has no days to show: attendance isn't for them. `next`: what the button does, or null without one. */
export async function myAttendance(v: Viewer, now = new Date()): Promise<{ next: "IN" | "OUT" | null; place: boolean; today: DayRow; week: DayRow[]; missing: DayRow[] } | null> {
  const id = v.employeeId;
  if (!id) return null;
  const [zone, all] = await Promise.all([companyZone(), daysOf(prisma, [id], addDays(v.today, -LOOK_BACK), addDays(v.today, 1), v.today, now)]);
  const { person: p, days } = all.get(id)!, nowAt = wallClock(zone)(now), shiftOn = (day: Day) => p.marksBy(day)?.shift ?? null;
  if (!days.some((d) => d.rule && d.day <= v.today)) return null;
  const way = nextWay(days.flatMap((d) => d.marks), nowAt, shiftOn), day = dayFor({ at: nowAt, way }, shiftOn);
  const today = days.find((d) => d.day === day) ?? days.at(-1)!, rule = today.day === day ? today.rule : null;
  const past = days.filter((d) => d.day <= today.day).reverse();
  return {
    next: rule && rule.way !== "FILE" ? way : null, place: rule?.way === "PLACE", today, week: past.slice(0, 7),
    missing: past.filter((d) => d.rule && d.day < today.day && (d.state === "INCOMPLETE" || d.state === "ABSENT")),
  };
}

/** For the menu: is attendance for this person at all? */
export async function hasAttendance(v: Viewer): Promise<boolean> {
  if (!v.employeeId || !(await prisma.attendanceRule.count())) return false;
  const p = (await timelines(prisma, [v.employeeId], v.today)).people.get(v.employeeId)!;
  return Array.from({ length: LOOK_BACK + 1 }, (_, i) => addDays(v.today, -i)).some((day) => p.here(day) && p.marksBy(day));
}
