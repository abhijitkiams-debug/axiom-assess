/** Leave in words. Pure, so forms in the browser may use it too. */
import { showDay, type Day } from "../people/fields";
import type { EntryKind, Give } from "./balance";

export const KIND_LABEL: Record<EntryKind, string> = {
  OPENING: "Opening balance", EARNED: "Earned", LEAVING: "Leaving", GIVEN: "Given", TAKEN: "Leave", RETURNED: "Given back", CARRIED: "Carried over", LAPSED: "Lapsed", ENCASH: "For encashment", CORRECTED: "Corrected",
};
export const STATE_LABEL = { WAITING: "Waiting", APPROVED: "Approved", DECLINED: "Turned down", CANCELLED: "Cancelled" } as const;
export type State = keyof typeof STATE_LABEL;
export const STATE_TONE = { WAITING: "amber", APPROVED: "green", DECLINED: "red", CANCELLED: "gray" } as const satisfies Record<State, string>;
export const GIVE_LABEL: Record<Give, string> = { YEARLY: "All at the start of the year", MONTHLY: "A part each month", WORKED: "For days worked", HAND: "Only when HR gives it", NONE: "No balance is kept" };

/** 1150 is "11.5". */
export const showDays = (amount: number) => String(Math.round(amount) / 100);
export const dayCount = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** "14 Jan 2027 to 18 Jan 2027", and which halves are worked. */
export const showSpan = (r: { fromDay: Day; toDay: Day; fromHalf: boolean; toHalf: boolean }) =>
  r.fromDay === r.toDay ? `${showDay(r.fromDay)}${r.fromHalf ? ", second half" : r.toHalf ? ", first half" : ""}`
    : `${showDay(r.fromDay)}${r.fromHalf ? " from midday" : ""} to ${showDay(r.toDay)}${r.toHalf ? " until midday" : ""}`;

type Said = {
  offered: boolean; give: string; days: number; workedPer: number | null; workedAfter: number | null; canAsk: boolean; halfDays: boolean; mostAtOnce: number | null; noticeDays: number;
  documentAfter: number | null; carry: number | null; rest: string; lapseDays: number | null; waitMonths: number; countsOff: boolean;
};
/** What a rule says, for whoever sets it up. */
export function ruleSays(r: Said): string {
  if (!r.offered) return "Not offered.";
  const a = r.days / 100;
  return [
    { YEARLY: `${dayCount(a)} a year, at the start.`, MONTHLY: `${dayCount(a)} a year, a part each month.`, WORKED: `One day for every ${r.workedPer} worked, once ${r.workedAfter} are worked in the year.`, HAND: `Given by HR${a ? `, up to ${dayCount(a)}` : ""}.`, NONE: "No balance is kept." }[r.give],
    ...(r.give === "NONE" || r.give === "HAND" ? [] : [r.carry === null ? "All of it carries over." : r.carry ? `Up to ${dayCount(r.carry / 100)} carry over; the rest ${r.rest === "ENCASH" ? "is marked for encashment" : "lapses"}.` : r.rest === "ENCASH" ? "What is left is marked for encashment." : "What is left lapses."]),
    ...(r.canAsk ? [] : ["HR records it."]), ...(r.halfDays ? [] : ["Whole days only."]), ...(r.mostAtOnce ? [`At most ${dayCount(r.mostAtOnce)} at once.`] : []), ...(r.noticeDays ? [`${dayCount(r.noticeDays)} of notice.`] : []),
    ...(r.documentAfter !== null ? [`A document for more than ${dayCount(r.documentAfter)}.`] : []), ...(r.lapseDays ? [`Days HR gives lapse after ${dayCount(r.lapseDays)}.`] : []),
    ...(r.waitMonths ? [`From ${r.waitMonths} months after joining.`] : []), ...(r.countsOff ? ["Days off inside it count."] : []),
  ].join(" ");
}
