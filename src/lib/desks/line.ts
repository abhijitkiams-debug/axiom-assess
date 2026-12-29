/**
 * An item's line (run-the-day D6, FR-B3, FR-B6): which step can follow which, and who has it after. Pure; assets.ts saves it, and the database
 * keeps every entry as it was written.
 */
import { showDay, type Day } from "../people/fields";

export const STATES = { STOCK: "In stock", WITH: "With someone", NOT_RECEIVED: "Not received", REPAIR: "In repair", LOST: "Lost", RETIRED: "Retired" } as const;
export type AssetState = keyof typeof STATES;
export const STEPS = {
  ADDED: "Added", GIVEN: "Given", CONFIRMED: "Confirmed", NOT_RECEIVED: "Not received", DAMAGED: "Damaged", KEPT: "Stays with them", RETURNED: "Returned", LOST: "Lost",
  FOUND: "Found", REPAIR: "Sent to repair", REPAIRED: "Back from repair", RETIRED: "Retired",
} as const;
export type Step = keyof typeof STEPS;
/** The last entry: the state after it, whose it is, and what it said. */
export type Now = { state: AssetState; holderId: string | null; step: Step; on: Day };

/** From which states a step can be taken, where it leads, and whether who had it stays on it. */
const RULES: Record<Exclude<Step, "ADDED">, { from: AssetState[]; to: AssetState; keeps?: true }> = {
  GIVEN: { from: ["STOCK"], to: "WITH" },
  CONFIRMED: { from: ["WITH"], to: "WITH", keeps: true },
  NOT_RECEIVED: { from: ["WITH"], to: "NOT_RECEIVED", keeps: true },
  DAMAGED: { from: ["WITH"], to: "WITH", keeps: true },
  KEPT: { from: ["WITH"], to: "WITH", keeps: true },
  RETURNED: { from: ["WITH", "NOT_RECEIVED"], to: "STOCK" },
  LOST: { from: ["WITH", "NOT_RECEIVED"], to: "LOST", keeps: true },
  FOUND: { from: ["LOST"], to: "STOCK" },
  REPAIR: { from: ["STOCK"], to: "REPAIR" },
  REPAIRED: { from: ["REPAIR"], to: "STOCK" },
  RETIRED: { from: ["STOCK", "REPAIR", "LOST"], to: "RETIRED" },
};

export function next(now: Now | null, step: Step, x: { holderId?: string; on: Day }): { state: AssetState; holderId: string | null } | { why: string } {
  if (step === "ADDED" || !now) return step === "ADDED" && !now ? { state: "STOCK", holderId: null } : { why: "That can’t be done with this item now. Reload the page." };
  const rule = RULES[step];
  if (!rule.from.includes(now.state)) return { why: step === "GIVEN" && now.holderId ? "Someone has this item. It goes back to stock before it goes to someone else." : "That can’t be done with this item now. Reload the page." };
  if ((step === "CONFIRMED" || step === "NOT_RECEIVED") && now.step !== "GIVEN") return { why: "This has been answered already." };
  if (step === "KEPT" && now.step !== "DAMAGED") return { why: "Nobody has said this item is damaged. Reload the page." };
  if (step === "GIVEN" && !x.holderId) return { why: "Choose who gets it." };
  if (x.on < now.on) return { why: `The last entry is of ${showDay(now.on)}. Choose that day or a later one.` };
  return { state: rule.to, holderId: step === "GIVEN" ? x.holderId! : rule.keeps ? now.holderId : null };
}

export type Entry = Now & { condition: string | null };
export type Holding = { holderId: string; from: Day; until: Day | null; end: Step | null; condition: string | null };
/** Who had it, from which day until which (AC-B2). It ends on the day it came back, was lost, or turned out never to have reached them. */
export function holdings(line: Entry[]): Holding[] {
  const all: Holding[] = [];
  for (const e of line) {
    const last = all.at(-1);
    if (e.step === "GIVEN") all.push({ holderId: e.holderId!, from: e.on, until: null, end: null, condition: null });
    else if (last && !last.until && e.state !== "WITH") Object.assign(last, { until: e.on, end: e.step, condition: e.condition });
  }
  return all;
}
