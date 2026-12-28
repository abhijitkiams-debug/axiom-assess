/** Words for openings and applications. Pure, so pages in the browser may use it too. */
export const OPENING_STATES = ["DRAFT", "OPEN", "PAUSED", "CLOSED"] as const;
export type OpeningState = (typeof OPENING_STATES)[number];
export const OPENING_LABEL: Record<OpeningState, string> = { DRAFT: "Draft", OPEN: "Open", PAUSED: "Paused", CLOSED: "Closed" };
export const OPENING_TONE = { DRAFT: "gray", OPEN: "green", PAUSED: "amber", CLOSED: "dark" } as const satisfies Record<OpeningState, string>;

/** Where an applicant stands, worked out in one place: stageSql in applicants.ts. */
export const STAGES = ["RECEIVED", "IN_PROGRESS", "OFFER", "NOT_GOING_AHEAD", "WITHDREW"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = { RECEIVED: "Received", IN_PROGRESS: "In progress", OFFER: "Offer", NOT_GOING_AHEAD: "Not going ahead", WITHDREW: "Withdrew" };
export const STAGE_TONE = { RECEIVED: "brand", IN_PROGRESS: "amber", OFFER: "green", NOT_GOING_AHEAD: "gray", WITHDREW: "gray" } as const satisfies Record<Stage, string>;

/** Why someone was turned down. Never shown to them. */
export const REASONS = { SKILLS: "Skills", EXPERIENCE: "Experience", LOCATION: "Location", NOTICE: "Notice period", FILLED: "Place filled", NO_REPLY: "No reply", OTHER: "Other" } as const;
export type Reason = keyof typeof REASONS;
export const isReason = (x: unknown): x is Reason => typeof x === "string" && Object.hasOwn(REASONS, x);

/** Where a job is posted, by the ?from= in the address HR copies for that place. */
export const SOURCES = { linkedin: "LinkedIn", naukri: "Naukri", indeed: "Indeed", whatsapp: "WhatsApp" } as const;
export const OWN_SITE = "Our site";
export const REFERRED = "Referral"; // by an employee's link
