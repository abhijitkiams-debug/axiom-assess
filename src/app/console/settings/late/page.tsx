import { ActionForm, Submit } from "@/components/forms";
import SettingsPage from "@/components/SettingsPage";
import { Card, Field } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { homeLimits, LIMITS, MOST_DAYS, type LimitKey } from "@/lib/home/limits";
import { saveLimits } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "When something is late" };

export default async function Late() {
  await requireRole("SUPER_ADMIN");
  const limits = await homeLimits();
  return (
    <SettingsPage group="people" title="When something is late" about="Working days each thing may wait. Weekends and holidays of the place it belongs to don’t count.">
      <Card>
        <ActionForm action={saveLimits} className="space-y-3">
          <div className="grid grid-cols-2 items-end gap-3">
            {(Object.keys(LIMITS) as LimitKey[]).map((k) => (
              <Field key={k} label={LIMITS[k].label}><input name={k} type="number" inputMode="numeric" min={0} max={MOST_DAYS} step={1} required className="input" defaultValue={limits[k]} /></Field>
            ))}
          </div>
          <Submit>Save days</Submit>
        </ActionForm>
      </Card>
    </SettingsPage>
  );
}
