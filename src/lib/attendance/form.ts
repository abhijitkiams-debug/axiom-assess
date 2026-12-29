/** Reading attendance forms. Times are typed as 09:30 and kept as minutes after midnight. */
import { need, refuse, text } from "../people/form";
import type { Times } from "./fixes";

export function time(f: FormData, k: string, what: string): number {
  const x = /^(\d{2}):(\d{2})(:\d{2})?$/.exec(need(f, k, 8, `Enter ${what}.`));
  return x && Number(x[1]) < 24 && Number(x[2]) < 60 ? Number(x[1]) * 60 + Number(x[2]) : refuse(`Enter ${what} as hours and minutes.`);
}
/** An Out at or before the In is on the next day. */
export function timesFrom(f: FormData): Times {
  const inAt = time(f, "inAt", "the time in"), out = time(f, "outAt", "the time out");
  return { inAt, outAt: out > inAt ? out : out + 1440 };
}
/** How HR settles a day: a part of it, or the times. */
export const settledAs = (f: FormData): { amount: number } | Times => {
  const as = text(f, "as", 5);
  return as === "times" ? timesFrom(f) : /^\d+$/.test(as) ? { amount: Number(as) } : refuse("Choose how the day counts.");
};
/** A place as maps copy it: 12.9716, 77.5946. */
export function placeFrom(f: FormData): { lat: number; lng: number } {
  const x = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(need(f, "place", 60, "Enter where it is."));
  return x ? { lat: Number(x[1]), lng: Number(x[2]) } : refuse("Copy both numbers from a map, such as 12.9716, 77.5946.");
}
