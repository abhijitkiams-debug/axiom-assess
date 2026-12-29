/** The words of probation and exits. Pure, so pages in the browser may use it too. */

export const EXIT_KINDS = {
  RESIGNED: "Resigned", DISMISSED: "Dismissed", RETRENCHED: "Retrenched", CONTRACT_END: "Contract ended", RETIRED: "Retired", DIED: "Died", ABSENT: "Stopped coming to work",
} as const;
export type ExitKind = keyof typeof EXIT_KINDS;
/** Axiom works out a last day only where someone gives notice. For the rest HR enters it. */
export const WITH_NOTICE: ExitKind[] = ["RESIGNED", "RETRENCHED"];
/** What HR reads before confirming, for each kind. */
export const KIND_ABOUT: Record<ExitKind, string> = {
  RESIGNED: "They asked to leave. Their notice gives the last day; you confirm it or agree another.",
  DISMISSED: "The company ends their job. Enter the last day that was decided.",
  RETRENCHED: "Their job is no longer needed. Notice gives the last day; you confirm it or enter another.",
  CONTRACT_END: "Their contract ends. Enter its last day.",
  RETIRED: "They retire. Enter the last day.",
  DIED: "We are sorry. Enter the date, and nothing will be asked of them. Their emergency contact is below.",
  ABSENT: "They stopped coming to work. Enter the last day they worked, once you have decided that they have left.",
};

/** Why someone resigns. */
export const REASONS = {
  ROLE: "A job elsewhere", PAY: "Pay", GROWTH: "Room to grow", TEAM: "My manager or team", STUDY: "Study", FAMILY: "Family or health", MOVE: "Moving away", OTHER: "Something else",
} as const;
export type Reason = keyof typeof REASONS;

export const EXIT_STATES = { ASKED: "Waiting for HR", CONFIRMED: "Last day confirmed", WITHDRAWN: "Withdrawn", CANCELLED: "Cancelled" } as const;
export type ExitState = keyof typeof EXIT_STATES;

/** What a manager may suggest about someone's probation. */
export const VIEWS = { CONFIRM: "Confirm", EXTEND: "Extend", END: "End their job" } as const;
export type View = keyof typeof VIEWS;
export const isOneOf = <T extends object>(list: T, x: unknown): x is keyof T => typeof x === "string" && Object.hasOwn(list, x);
