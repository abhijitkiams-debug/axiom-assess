/** Is a policy someone's, do they still have to accept it, and by when (run-the-day FR-A5)? Worked out each time, never stored. Pure. */
import { addDays, type Day } from "../people/fields";

export type VersionOn = { id: string; n: number; startsOn: Day; mustAccept: boolean; days: number; again: boolean };
export type Standing = { applies: boolean; version: string | null; state: "accepted" | "waiting" | "late" | "none"; due: Day | null };

/** Those that have been the current one: a version overtaken before its day never was. */
const started = (versions: VersionOn[], today: Day) =>
  versions.filter((v) => v.startsOn <= today && !versions.some((w) => w.n > v.n && w.startsOn < v.startsOn)).sort((a, b) => a.n - b.n);
/** The one people read today: the newest that has started. */
export const currentVersion = <V extends VersionOn>(versions: V[], today: Day) => started(versions, today).at(-1) as V | undefined;

/**
 * `versions`: the published ones. `since`: the day they came to it, by joining or by moving into its group; null: it isn't theirs today.
 * `accepted`: in this time of working here.
 */
export function standing(x: { versions: VersionOn[]; since: Day | null; onLeave: (day: Day) => boolean; accepted: { versionId: string }[] }, today: Day): Standing {
  const all = started(x.versions, today), now = all.at(-1);
  if (!now || x.since === null) return { applies: false, version: null, state: "none", due: null };
  const is = { applies: true, version: now.id };
  if (!now.mustAccept) return { ...is, state: "none", due: null };
  // A yes to any since the last that asked again is a yes to the current one.
  const asked = all.filter((v) => v.mustAccept), counts = asked.slice(Math.max(0, asked.findLastIndex((v) => v.again)));
  if (x.accepted.some((a) => counts.some((v) => v.id === a.versionId))) return { ...is, state: "accepted", due: null };
  // The first of them without a break set the date: a small change gives nobody more time.
  let first = all.length - 1;
  while (first > 0 && !all[first].again && all[first - 1].mustAccept) first--;
  const since = x.since, met = all.slice(first).findLast((v) => v.startsOn <= since) ?? all[first]; // the one that was out when they came
  let due = since > met.startsOn ? since : met.startsOn;
  for (let left = met.days; left > 0;) {
    due = addDays(due, 1);
    if (!x.onLeave(due)) left--;
  }
  return { ...is, state: today > due ? "late" : "waiting", due };
}
