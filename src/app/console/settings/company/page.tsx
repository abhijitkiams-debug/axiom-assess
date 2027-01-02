import { ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Card, Field } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { unnamed } from "@/lib/company";
import { companyId, prisma } from "@/lib/db";
import { getBaseUrl } from "@/lib/settings";
import { saveCompanyName } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Company" };

export default async function Company() {
  await requireRole("SUPER_ADMIN");
  const [base, company] = await Promise.all([getBaseUrl(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true, slug: true } })]), named = !unnamed(company);
  return (
    <SettingsPage group="company" title="Company">
      <Card>
        <ActionForm action={saveCompanyName} className="space-y-3">
          <Field label="Name" hint="On your jobs page, for anyone to see."><input name="name" className="input" required maxLength={120} defaultValue={named ? company.name : ""} autoComplete="organization" /></Field>
          <Field label="Web address" hint={named ? <>Your jobs are at <span className="break-all">{base}/c/{company.slug}/jobs</span>. Links you’ve shared stop working if this changes.</> : "Small letters, digits and hyphens, such as your company’s name. It becomes part of every job’s address."}><input name="slug" className="input" required maxLength={40} defaultValue={named ? company.slug : ""} autoCapitalize="none" autoComplete="off" spellCheck={false} /></Field>
          <Submit>Save company</Submit>
        </ActionForm>
      </Card>
    </SettingsPage>
  );
}
