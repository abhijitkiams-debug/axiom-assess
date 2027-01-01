import { removeMyNumber, saveMyNumber, saveMyReminders } from "@/app/agent-actions";
import { MY_NUMBER } from "@/lib/agent/reminders";
import { agentSetup } from "@/lib/agent/setup";
import { ActionButton, ActionForm, Submit } from "./forms";
import { Card, Field } from "./ui";

/** One's own say about being reminded (agent-chases Part D). `staff`: they may give a number; a candidate's is with their application. */
export default async function Reminders({ off, number, staff }: { off: boolean; number: string | null; staff?: boolean }) {
  if (!off && !number && !(await agentSetup()).on) return null; // nobody reminds anybody; what somebody said before can still be taken back
  return (
    <Card title="Reminders">
      {staff && (number || !off) && (number ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 pb-5">
          <p className="min-w-0 flex-1 basis-56 text-sm text-ink-700"><span className="font-semibold tabular-nums text-ink-900">{number}</span><br />{MY_NUMBER}</p>
          <ActionButton action={removeMyNumber}>Remove number</ActionButton>
        </div>
      ) : (
        <ActionForm action={saveMyNumber} className="mb-5 max-w-md space-y-3 border-b border-ink-100 pb-5">
          <Field label="Number for work messages, if you like" hint="With the country code, such as +91 98765 43210."><input name="number" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} required className="input" /></Field>
          <label className="flex items-start gap-2.5 text-sm text-ink-800"><input type="checkbox" name="yes" required className="mt-0.5 h-4 w-4 shrink-0" />{MY_NUMBER}</label>
          <Submit className="btn-outline">Save number</Submit>
        </ActionForm>
      ))}
      <ActionForm action={saveMyReminders}>
        <input type="hidden" name="on" value={off ? "yes" : "no"} />
        <p className="mb-3 max-w-[65ch] text-sm text-ink-700">{off ? "You get no reminders. What waits for you is still on your pages in Axiom." : "When something waits for you, somebody here may remind you on WhatsApp."}</p>
        <Submit className="btn-outline">{off ? "Allow reminders" : "No reminders"}</Submit>
      </ActionForm>
    </Card>
  );
}
