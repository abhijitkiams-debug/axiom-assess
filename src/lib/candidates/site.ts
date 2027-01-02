/** Anyone leaves a profile without a job, and takes it back (apply-page FR-1, FR-5). Nobody here is signed in. HR finds them under “No job yet” (ADR-017). */
import { createHash, randomUUID } from "node:crypto";
import { companyOfSlug, unnamed, type PublicCompany } from "../company";
import { prisma, runAs } from "../db";
import { fingerprint } from "../openings/applicants";
import { Closed, door, formKeyIn, sentBy, type Answer } from "../openings/apply";
import { FULL_OF_PROFILES } from "../openings/openings";
import { OWN_SITE } from "../openings/state";
import { companyToday } from "../people/access";
import { toDay, todayIn, type Day } from "../people/fields";
import { isUniqueViolation } from "../students";
import { formOf, type Form, type Setting } from "./form";
import { lastDayOf, sealFile } from "./prospects";
import { settingsOf, toldIn } from "./told";

export const PROFILE_LIMIT = { address: 10, company: 200 }; // an hour
/** In place of someone in HR, where a prospect says who added them. */
export const BY_THEMSELVES = "site";

/** What the person agrees to, kept with their profile word for word. */
export const profileConsent = (company: string) =>
  `I agree that ${company} may keep and use what I send here, including my resume, to consider me for jobs there. If I don't join, it is all deleted: 12 months from today or, if I am considered for a job, within 12 months of that job closing. I can withdraw at any time from my private page.`;

/** Whether HR takes profiles at all: a setting among the form's. Nobody can agree to a company that hasn't said its name. */
export const PROFILES = "profiles";
const taken = (rows: Setting[], company: PublicCompany) => !unnamed(company) && !rows.some((r) => r.key === PROFILES && r.rule === "OFF");

export async function profilePage(slug: string): Promise<{ company: PublicCompany; open: boolean; form: Form; consent: string; today: Day } | null> {
  const company = await companyOfSlug(slug);
  return company && runAs(company.id, async () => {
    const rows = await settingsOf(null);
    return { company, open: taken(rows, company), form: formOf(rows, null), consent: profileConsent(company.name), today: await companyToday() };
  });
}

export const leaveProfile = (slug: string, req: Request): Promise<Answer> => door(slug, req, {
  name: "profile", limit: PROFILE_LIMIT, full: FULL_OF_PROFILES, notThere: "This page was not found.", there: async () => true,
  take: async (company, f) => {
    const key = formKeyIn(f), code = createHash("sha256").update(`status:profile:${key}`).digest("base64url"), statusHash = fingerprint(code);
    const sent = async () => !!(await prisma.prospect.count({ where: { statusHash } })) || !!(await prisma.application.count({ where: { statusHash } })); // or in a job by now
    if (await sent()) return code;
    const rows = await settingsOf(null), today = await companyToday();
    if (!taken(rows, company)) throw new Closed("We aren’t taking profiles at the moment. Look at the open jobs instead.");
    const { typed, told, resume } = await sentBy(f, formOf(rows, null), today, { older: false }), id = randomUUID();
    try {
      await prisma.$transaction(async (tx) => {
        await tx.prospect.create({
          data: { id, ...typed, ...toldIn(told, id), source: OWN_SITE, formKey: fingerprint(key), statusHash, consentText: profileConsent(company.name), consentAt: new Date(), deleteOn: lastDayOf(today), addedById: BY_THEMSELVES, file: { create: sealFile(resume, id) } },
          select: { id: true },
        });
        await tx.auditLog.create({ data: { action: "prospect.create", entity: "prospect", entityId: id } });
      });
    } catch (e) {
      if (!isUniqueViolation(e) || !(await sent())) throw e; // the same form, pressed twice at once
    }
    return code;
  },
});

/** For whoever holds the link. Null: not there, or in a job by now, where statusOf knows it. */
export async function profileStatus(slug: string, code: string): Promise<{ sentOn: Day; until: Day } | null> {
  const company = await companyOfSlug(slug);
  return company && runAs(company.id, async () => {
    const p = await prisma.prospect.findUnique({ where: { statusHash: fingerprint(code) }, select: { createdAt: true, deleteOn: true } });
    if (!p) return null;
    const { timeZone } = await prisma.company.findUniqueOrThrow({ where: { id: company.id }, select: { timeZone: true } });
    return { sentOn: todayIn(timeZone, p.createdAt), until: toDay(p.deleteOn) };
  });
}

/** All of it goes at once, the resume too. False: nothing there by that link. */
export async function withdrawProfile(slug: string, code: string): Promise<boolean> {
  const company = await companyOfSlug(slug);
  return !!company && runAs(company.id, () => prisma.$transaction(async (tx) => {
    const [gone] = await tx.$queryRaw<{ id: string }[]>`DELETE FROM "Prospect" WHERE "statusHash" = ${fingerprint(code)} RETURNING "id"`;
    if (gone) await tx.auditLog.create({ data: { action: "prospect.withdraw", entity: "prospect", entityId: gone.id } });
    return !!gone;
  }));
}
