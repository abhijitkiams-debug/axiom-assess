import { ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Card, Field } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getHelp, KEEP_MONTHS } from "@/lib/desks/help-setup";
import { saveHelp } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help settings" };

export default async function Help() {
  await requireRole("SUPER_ADMIN");
  const help = await getHelp();
  return (
    <SettingsPage group="people" title="Help">
      <Card>
        <ActionForm action={saveHelp} className="space-y-3">
          <Field label="Who to contact about harassment" hint="Shown on everyone’s Help page, such as the name, phone and email of your committee. No desk ever gets these."><textarea name="contact" className="input min-h-24" maxLength={500} defaultValue={help.contact} /></Field>
          <Field label="Delete closed questions, with their files"><select name="months" className="input" defaultValue={help.months}>{KEEP_MONTHS.map((m) => <option key={m} value={m}>{m} months after they were closed</option>)}</select></Field>
          <Submit>Save help</Submit>
        </ActionForm>
      </Card>
    </SettingsPage>
  );
}
