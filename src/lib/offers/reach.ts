/**
 * What a company-made role has of an offer (ADR-016). HR and Company Admin have all of it. Pure.
 * A letter says the salary, so reading or making one takes the salary tick. What a joiner sends may be a PAN card, so that takes the papers tick.
 */
import { isHiringAdmin, manages, sees } from "../access";
import { tick, type Module, type Tick } from "../modules";
import type { SessionUser } from "../session";
import type { Action } from "./terms";

type Asker = Pick<SessionUser, "role" | "staff">;

export const makesOffers = (u: Asker) => manages(u, "OFFERS") && tick(u, "SALARY");
export const makesAppointments = (u: Asker) => manages(u, "JOINING") && tick(u, "SALARY");
export const checksDocuments = (u: Asker) => manages(u, "JOINING") && tick(u, "PAPERS");

/** What may happen to an offer next, and who of those who see it may do it. Approving is never given to a company-made role (ADR-016, D2). */
export const mayDo = (u: Asker, a: Action): boolean =>
  a === "approve" || a === "sendBack" ? isHiringAdmin(u)
  : a === "edit" || a === "revise" || a === "pay" ? makesOffers(u)
  : a === "submit" || a === "extend" || a === "answer" || a === "withdraw" ? manages(u, "OFFERS")
  : a === "appoint" ? makesAppointments(u)
  : manages(u, "JOINING");

/** `kind`: of an OfferFile. */
export const readsFile = (u: Asker, kind: string) =>
  kind === "DOCUMENT" ? sees(u, "JOINING") && tick(u, "PAPERS") : sees(u, kind.startsWith("APPOINTMENT") ? "JOINING" : "OFFERS") && tick(u, "SALARY");

const LETTER_TICK: Partial<Record<string, Tick>> = { OFFER: "SALARY", APPOINTMENT: "SALARY", PROMOTION: "SALARY", OTHER: "PAPERS" }; // an added "Something else" may be a scan of anything
/** `purpose`: of an EmployeeFile. */
export const readsLetter = (u: Asker, purpose: string) => sees(u, "LETTERS") && (!LETTER_TICK[purpose] || tick(u, LETTER_TICK[purpose]));

/** An offer's page belongs to both modules: the one they come in by. */
export const offerModule = (u: Asker): Module => (sees(u, "OFFERS") ? "OFFERS" : "JOINING");
