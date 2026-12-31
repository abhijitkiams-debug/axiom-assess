/** What an offer is and what may happen to it next (offer-and-join, DESIGN section 2). Pure, so pages in the browser may use it too. */
import type { Day, EmploymentType } from "../people/fields";

export const OFFER_STATES = ["DRAFT", "WAITING", "SENT", "ACCEPTED", "DECLINED", "EXPIRED", "WITHDRAWN", "JOINED", "NO_SHOW"] as const;
export type OfferState = (typeof OFFER_STATES)[number];
export const OFFER_LABEL: Record<OfferState, string> = {
  DRAFT: "Draft", WAITING: "Waiting for approval", SENT: "Sent", ACCEPTED: "Accepted", DECLINED: "Declined", EXPIRED: "Expired", WITHDRAWN: "Withdrawn", JOINED: "Joined", NO_SHOW: "Did not join",
};
export const OFFER_TONE = { DRAFT: "gray", WAITING: "amber", SENT: "brand", ACCEPTED: "green", DECLINED: "red", EXPIRED: "gray", WITHDRAWN: "gray", JOINED: "green", NO_SHOW: "red" } as const satisfies Record<OfferState, string>;
/** One of these at a time per person, held by the database too (Offer_one_live). */
export const LIVE: OfferState[] = ["DRAFT", "WAITING", "SENT", "ACCEPTED"];

/** The state on a day: an unanswered offer has expired once its last day is over. Never stored, so nothing has to run at midnight. */
export const stateOn = (o: { state: OfferState; answerBy: Day | null }, today: Day): OfferState => (o.state === "SENT" && o.answerBy && o.answerBy < today ? "EXPIRED" : o.state);

const FROM = {
  edit: ["DRAFT"],
  submit: ["DRAFT"],
  approve: ["WAITING"],
  sendBack: ["WAITING"],
  extend: ["SENT", "EXPIRED"],
  answer: ["SENT"],
  revise: ["SENT", "ACCEPTED", "EXPIRED"],
  withdraw: ["DRAFT", "WAITING", "SENT", "ACCEPTED", "EXPIRED"],
  pay: ["DRAFT", "SENT", "ACCEPTED", "JOINED"], // once approved, only when there was none to approve
  prepare: ["ACCEPTED"], // date, background check and hold
  join: ["ACCEPTED"], // or did not join
  follow: ["ACCEPTED", "JOINED"], // documents and tasks: some are due after the first day
  appoint: ["JOINED"],
} as const satisfies Record<string, readonly OfferState[]>;
export type Action = keyof typeof FROM;
/** `state` as stateOn gives it. `closed`: the clean-up has ended it for good, 30 days after its last day. */
export const can = (action: Action, state: OfferState, closed = false) => (FROM[action] as readonly OfferState[]).includes(state) && !(closed && (action === "extend" || action === "revise"));

export const DECLINE_REASONS = { PAY: "The pay", OTHER_OFFER: "I took another offer", ROLE: "The role isn't right for me", LOCATION: "The location", PERSONAL: "Personal reasons", OTHER: "Something else" } as const;
export type DeclineReason = keyof typeof DECLINE_REASONS;

const plain = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
/** The name typed to accept, whatever its case or spacing. */
export const sameName = (typed: string, name: string) => plain(typed) !== "" && plain(typed) === plain(name);

/** Why this can't be submitted yet, or null. */
export function unready(x: { title: string; employmentType: EmploymentType | null; joinOn: Day | null; answerBy: Day | null; letterId: string | null }, today: Day): string | null {
  if (!x.title.trim()) return "Enter the job title.";
  if (!x.employmentType) return "Choose an employment type.";
  if (!x.joinOn) return "Enter the joining date.";
  if (!x.answerBy) return "Enter the last day to answer.";
  if (!x.letterId) return "Add the offer letter.";
  return wrongLastDay(x.answerBy, x.joinOn, today);
}

export const wrongLastDay = (answerBy: Day, joinOn: Day, today: Day): string | null =>
  answerBy > joinOn ? "The last day to answer can't be after the joining date." : answerBy < today ? "The last day to answer has passed. Choose a later one." : null;
