/** What somebody told in the application form beside the five facts, as it is kept: on an application, or on a prospect. Whoever copies or clears one of those uses these. */
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { open, seal } from "../secrets";
import { isHiringAdmin } from "../access";
import { tick } from "../modules";
import type { Profile } from "../profile";
import type { SessionUser } from "../session";
import { factsOf } from "./facts";
import { formOf, type Job, type Sent, type Setting } from "./form";
import { fromKept, type Person } from "./profile";

const sealedFor = (id: string) => `expected-pay:${id}`;
type Kept = { id: string; kind: string | null; profile: Prisma.JsonValue; answers: Prisma.JsonValue; expectedPay: string | null };

export const openPay = (x: Pick<Kept, "id" | "expectedPay">): number | null => (x.expectedPay === null ? null : open<number>(x.expectedPay, sealedFor(x.id)));
const sealPay = (pay: number | null, id: string) => (pay === null ? null : seal(pay, sealedFor(id)));

/** From the form, for the row with this id. Null: a page opened before there was such a form. */
export const toldIn = (sent: Sent | null, id: string) =>
  sent && { ...sent.facts, kind: sent.kind, profile: sent.profile as Prisma.InputJsonObject, answers: sent.answers as Prisma.InputJsonValue, expectedPay: sealPay(sent.expectedPay, id) };
/** From one row to a new one. */
export const toldOf = (x: Kept, id: string) => ({ kind: x.kind, profile: x.profile ?? Prisma.DbNull, answers: x.answers ?? Prisma.DbNull, expectedPay: sealPay(openPay(x), id) });
/** When the person's details go but the row stays. */
export const NO_TOLD = { kind: null, profile: Prisma.DbNull, answers: Prisma.DbNull, expectedPay: null };

/** What an account last told one of these jobs, unless its own profile is newer. One with a phone alone says nothing: moving somebody into the rounds makes it. */
export const lastTold = (ids: string[], own: { updatedAt: Date } | null, p: Profile) =>
  prisma.application.findFirst({
    where: { id: { in: ids }, kind: { not: null }, ...(own && (p.summary || p.links.length || p.education.length || p.experience.length || p.skills.length) && { createdAt: { gt: own.updatedAt } }) },
    orderBy: { createdAt: "desc" }, include: { file: { select: { name: true, size: true } }, opening: { select: { id: true, takes: true } } },
  });

/** The company's form settings, and with a job also that job's. */
export const settingsOf = (openingId: string | null): Promise<Setting[]> =>
  prisma.formField.findMany({ where: { OR: [{ openingId: null }, ...(openingId ? [{ openingId }] : [])] }, orderBy: [{ place: "asc" }, { createdAt: "asc" }, { id: "asc" }] });

/** Who may see what somebody hopes to earn, of those who may open the person: HR, and a company-made role with the tick. Never an interviewer. */
export const readsPay = (u: SessionUser): boolean => isHiringAdmin(u) || (u.role === "STAFF" && tick(u, "SALARY"));

/** For CandidateProfile, to this reader. `job`: what was asked of them. `href`: where their resume is. */
export const personOf = async (
  u: SessionUser, x: Kept & Parameters<typeof factsOf>[0] & Pick<Person, "name" | "email" | "phone" | "note"> & { link: string | null; createdAt: Date; file: { name: string; size: number } | null }, job: Job | null, href: string,
): Promise<Person> =>
  fromKept({ ...x, ...factsOf(x), updated: job && x.createdAt /* HR may change who waits without one */ }, { form: formOf(await settingsOf(job?.id ?? null), job), pay: readsPay(u) ? openPay(x) : null, resume: x.file && { ...x.file, href } });
