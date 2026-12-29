/**
 * Who marks attendance and how, the shifts they work, and the sites they work at (time-and-exit FR-C1, FR-C4, FR-C6). For the whole company, so
 * the caller checks that whoever changes them sees everyone (BR-2). Who goes by which rule on a day is worked out in time/timeline.ts.
 */
import type { Prisma } from "@prisma/client";
import { peopleWrite, Refused, type Actor, type Tx } from "../people/changes";
import { addDays, isDay, toDay, type Day } from "../people/fields";
import { gone, groupFrom, LAST, named, once, whole } from "../time/setup";
import type { RuleWay, ShiftOf } from "./day";

export const WAYS = { APP: "On the web or a phone", PLACE: "On a phone, with where they are", FILE: "On a device, from its file" } as const satisfies Record<RuleWay, string>;
const FILE_BACK = 31; // a device's file is of days that have passed
const log = (tx: Tx, actor: Actor, what: string, entityId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: actor.id, action: `attendance.${what}`, entity: "attendance", entityId, meta } });
const same = (name: string, id: string | null) => ({ name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const }, ...(id && { id: { not: id } }) });

/* ------------------------------ Shifts ------------------------------ */

const TAKEN = "There is already a shift with this name.";
export const saveShift = (actor: Actor, id: string | null, x: ShiftOf & { name: string }): Promise<string> =>
  once(TAKEN, peopleWrite(async (tx) => {
    const { startsAt, endsAt, breakMinutes, grace } = x, data = { name: named(x.name), startsAt, endsAt, breakMinutes, grace };
    for (const t of [startsAt, endsAt]) whole(t, 0, 1439, "Enter the times as hours and minutes.");
    if (startsAt === endsAt) throw new Refused("The start and the end can’t be the same time.");
    whole(breakMinutes, 0, (endsAt - startsAt + 1440) % 1440 - 1, "The break has to be shorter than the shift.");
    whole(grace, 0, 240, "Enter the minutes of grace, up to 240.");
    if (await tx.shift.findFirst({ where: same(data.name, id), select: { id: true } })) throw new Refused(TAKEN);
    if (id) {
      const now = await tx.shift.findUnique({ where: { id } });
      if (!now) throw gone();
      const times = (s: ShiftOf) => [s.startsAt, s.endsAt, s.breakMinutes, s.grace].join();
      // Days that have passed would read differently.
      const used = async () => (await tx.attendanceRule.count({ where: { shiftId: id, startsOn: { lte: new Date(actor.today) } } })) || (await tx.rosterDay.count({ where: { shiftId: id, publishedAt: { not: null } } }));
      if (times(now) !== times(x) && (await used())) throw new Refused("This shift is being used, so its times stay. Add another shift, and use that from the day it changes.");
      await tx.shift.update({ where: { id }, data, select: { id: true } });
    }
    const at = id ?? (await tx.shift.create({ data, select: { id: true } })).id;
    await log(tx, actor, "shift", at, data);
    return at;
  }));

export const removeShift = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    // A draft nobody published and whose day has passed plans nothing any more.
    await tx.rosterDay.deleteMany({ where: { shiftId: id, publishedAt: null, day: { lt: new Date(actor.today) } } });
    const s = await tx.shift.findUnique({ where: { id }, select: { name: true, _count: { select: { rules: true, roster: true } } } });
    if (!s) throw gone();
    if (s._count.rules || s._count.roster) throw new Refused("This shift is being used by a rule or a roster, now or in the past.");
    await tx.shift.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "shift.remove", id, { name: s.name });
  });

/* ------------------------------ Who marks ------------------------------ */

export type AttendanceInput = { groupId: string; way: RuleWay; shiftId: string | null; startsOn: Day; endsOn: Day | null };
const started = "This rule has started, so what it says stays. End it, and add another from the next day.";

export const saveAttendance = (actor: Actor, id: string | null, x: AttendanceInput): Promise<string> =>
  peopleWrite(async (tx) => {
    if (!Object.hasOwn(WAYS, x.way)) throw new Refused("Choose how they mark from the list.");
    if (id) {
      const now = await tx.attendanceRule.findUnique({ where: { id }, select: { startsOn: true } });
      if (!now) throw gone();
      if (toDay(now.startsOn) <= actor.today) throw new Refused(started);
    }
    if (!isDay(x.startsOn) || x.startsOn < (x.way === "FILE" ? addDays(actor.today, -FILE_BACK) : actor.today)) throw new Refused(x.way === "FILE" ? `The first day can be up to ${FILE_BACK} days back.` : "The first day has to be today or later.");
    if (x.endsOn !== null && (!isDay(x.endsOn) || x.endsOn < x.startsOn)) throw new Refused("The last day can’t be before the first.");
    if (x.shiftId !== null && !(await tx.shift.findUnique({ where: { id: x.shiftId }, select: { id: true } }))) throw new Refused("Choose a shift from the list.");
    const data = { groupId: (await groupFrom(tx, x.groupId))!, way: x.way, shiftId: x.shiftId, startsOn: new Date(x.startsOn), endsOn: x.endsOn && new Date(x.endsOn) };
    if (id) await tx.attendanceRule.update({ where: { id }, data, select: { id: true } });
    const at = id ?? (await tx.attendanceRule.create({ data: { ...data, position: LAST }, select: { id: true } })).id;
    await log(tx, actor, "rule", at, { ...x });
    return at;
  });

/** The last day it counts; null lets it go on. */
export const endAttendance = (actor: Actor, id: string, endsOn: Day | null) =>
  peopleWrite(async (tx) => {
    const r = await tx.attendanceRule.findUnique({ where: { id }, select: { startsOn: true, endsOn: true } });
    if (!r) throw gone();
    if (r.endsOn && toDay(r.endsOn) < actor.today) throw new Refused("This rule has ended. Add another from today or later.");
    if (endsOn !== null && (!isDay(endsOn) || endsOn < actor.today || endsOn < toDay(r.startsOn))) throw new Refused("The last day has to be today or later, and not before it starts.");
    await tx.attendanceRule.update({ where: { id }, data: { endsOn: endsOn && new Date(endsOn) }, select: { id: true } });
    await log(tx, actor, "rule.end", id, { endsOn });
  });

export const removeAttendance = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    const r = await tx.attendanceRule.findUnique({ where: { id }, select: { startsOn: true, groupId: true } });
    if (!r) throw gone();
    if (toDay(r.startsOn) <= actor.today) throw new Refused(started);
    await tx.attendanceRule.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "rule.remove", id, { groupId: r.groupId });
  });

/* ------------------------------ Sites ------------------------------ */

export type SiteInput = { name: string; lat: number; lng: number; metres: number };
const SITE_TAKEN = "There is already a site with this name.";
export const saveSite = (actor: Actor, id: string | null, x: SiteInput): Promise<string> =>
  once(SITE_TAKEN, peopleWrite(async (tx) => {
    const data = { name: named(x.name), lat: x.lat, lng: x.lng, metres: x.metres };
    if (!(Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180)) throw new Refused("That is not a real place. Copy both numbers from a map, such as 12.9716, 77.5946.");
    whole(x.metres, 20, 50_000, "Enter the distance in metres, from 20 to 50,000.");
    if (await tx.site.findFirst({ where: same(data.name, id), select: { id: true } })) throw new Refused(SITE_TAKEN);
    if (id && !(await tx.site.updateMany({ where: { id }, data })).count) throw gone();
    const at = id ?? (await tx.site.create({ data, select: { id: true } })).id;
    await log(tx, actor, "site", at, data);
    return at;
  }));

export const removeSite = (actor: Actor, id: string) =>
  peopleWrite(async (tx) => {
    const s = await tx.site.findUnique({ where: { id }, select: { name: true } });
    if (!s) throw gone();
    await tx.site.delete({ where: { id }, select: { id: true } });
    await log(tx, actor, "site.remove", id, { name: s.name });
  });
