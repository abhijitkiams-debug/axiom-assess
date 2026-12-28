/** Finding a company when there is no session: public pages and background jobs (hrms-foundation). */
import { companyId, prisma, sys } from "./db";
import { Refused, type Actor } from "./people/changes";
import { isUniqueViolation } from "./students";

/** As it was set up, before anyone gave it a name. Its public pages would say so, so no job opens until that is done (openings). */
export const unnamed = (c: { name: string; slug: string }) => c.name === "Our company" || c.slug === "home";

/** The company's public name and web address, /c/<slug>/…. Its admin's own to change. */
export async function saveCompany(actor: Pick<Actor, "id">, x: { name: string; slug: string }): Promise<void> {
  const [name, slug] = [x.name.trim().replace(/\s+/g, " "), x.slug.trim().toLowerCase()];
  if (name.length < 2 || name.length > 120 || name === "Our company") throw new Refused("Enter your company's name, as people outside should see it.");
  if (!/^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/.test(slug) || slug === "home") throw new Refused("Enter a web address of 2 to 40 small letters, digits or hyphens, such as your company's name.");
  try {
    await prisma.$transaction([
      prisma.company.update({ where: { id: companyId() }, data: { name, slug }, select: { id: true } }),
      prisma.auditLog.create({ data: { actorId: actor.id, action: "company.update", entity: "company", meta: { name, slug } } }),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("That web address is taken. Choose another.");
    throw e;
  }
}

export async function activeCompanies(): Promise<string[]> {
  return (await sys.company.findMany({ where: { status: "ACTIVE" }, select: { id: true }, orderBy: { createdAt: "asc" } })).map((c) => c.id);
}

export const everyCompany = async (): Promise<string[]> => (await sys.company.findMany({ select: { id: true } })).map((c) => c.id);

export type PublicCompany = { id: string; name: string; slug: string };
/** By its web address, /c/<slug>/…. A suspended company has no public pages. */
export const companyOfSlug = (slug: string): Promise<PublicCompany | null> =>
  sys.company.findFirst({ where: { slug: slug.toLowerCase().replaceAll("\0", ""), status: "ACTIVE" }, select: { id: true, name: true, slug: true } });

export async function companyOfCertificate(code: string): Promise<string | null> {
  return (await sys.$queryRaw<{ id: string | null }[]>`SELECT app_company_of_certificate(${code}) AS id`)[0]?.id ?? null;
}

export async function companyOfShare(token: string): Promise<string | null> {
  return (await sys.$queryRaw<{ id: string | null }[]>`SELECT app_company_of_share(${token}) AS id`)[0]?.id ?? null;
}
