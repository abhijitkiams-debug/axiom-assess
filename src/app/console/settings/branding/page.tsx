import { ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Card, Field } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { saveSettings } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Branding and certificates" };

export default async function Branding() {
  await requireRole("SUPER_ADMIN");
  const s = (await prisma.setting.findFirst({ where: { key: "platform" } }))?.value as { name?: string; supportEmail?: string; certificateSignatory?: string; baseUrl?: string } | undefined;
  return (
    <SettingsPage group="company" title="Branding and certificates">
      <Card>
        <ActionForm action={saveSettings} className="space-y-3">
          <Field label="Platform name"><input name="name" className="input" defaultValue={s?.name ?? "Axiom Assess"} /></Field>
          <Field label="Support email"><input name="supportEmail" type="email" className="input" defaultValue={s?.supportEmail ?? ""} /></Field>
          <Field label="Certificate signatory"><input name="certificateSignatory" className="input" defaultValue={s?.certificateSignatory ?? ""} /></Field>
          <Field label="Platform URL (used in emailed links)"><input name="baseUrl" type="url" className="input" defaultValue={s?.baseUrl ?? "http://localhost:3100"} /></Field>
          <Submit>Save settings</Submit>
        </ActionForm>
      </Card>
    </SettingsPage>
  );
}
