/** Finding a company when there is no session: public pages and background jobs (hrms-foundation). */
import { sys } from "./db";

export async function activeCompanies(): Promise<string[]> {
  return (await sys.company.findMany({ where: { status: "ACTIVE" }, select: { id: true }, orderBy: { createdAt: "asc" } })).map((c) => c.id);
}

export const everyCompany = async (): Promise<string[]> => (await sys.company.findMany({ select: { id: true } })).map((c) => c.id);

export async function companyOfCertificate(code: string): Promise<string | null> {
  return (await sys.$queryRaw<{ id: string | null }[]>`SELECT app_company_of_certificate(${code}) AS id`)[0]?.id ?? null;
}

export async function companyOfShare(token: string): Promise<string | null> {
  return (await sys.$queryRaw<{ id: string | null }[]>`SELECT app_company_of_share(${token}) AS id`)[0]?.id ?? null;
}
