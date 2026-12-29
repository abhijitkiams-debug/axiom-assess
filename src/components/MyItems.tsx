import { answerItem, reportItem } from "@/app/my/desk-actions";
import type { Held } from "@/lib/desks/assets";
import { showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "./forms";
import { Badge, Card, Field } from "./ui";

/** "Do you have it?": the two answers to an item someone was just given. */
export const ItemAnswer = ({ item: h }: { item: Held }) => (
  <span className="flex flex-wrap gap-2">
    <ActionButton action={answerItem.bind(null, h.id, h.seq, true)} className="btn-primary btn-sm">I have it<span className="sr-only">: {h.tag}</span></ActionButton>
    <ActionButton action={answerItem.bind(null, h.id, h.seq, false)} confirm={`Tell ${h.desk} that you don’t have ${h.tag}?`}>I don’t have it<span className="sr-only">: {h.tag}</span></ActionButton>
  </span>
);

const SAID = { LOST: "You said it is lost. The desk settles it.", NOT_RECEIVED: "You said you don’t have it. The desk settles it." } as Partial<Record<Held["state"], string>>;
/** What someone holds, on their own record: to confirm, or to say it is damaged or lost (FR-B7). */
export default function MyItems({ items }: { items: Held[] }) {
  if (!items.length) return null;
  return (
    <Card title="What you hold" pad={false}>
      <ul className="divide-y divide-ink-100">
        {items.map((h) => (
          <li key={h.id} className="space-y-3 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-48">
                <p className="break-words font-semibold text-ink-900">{h.kind} {h.tag}</p>
                <p className="break-words text-ink-500">From {h.desk}, since {showDay(h.since)}{h.state === "WITH" ? "" : `. ${SAID[h.state]}`}</p>
              </div>
              {h.step === "DAMAGED" && <Badge tone="amber">You said it is damaged</Badge>}
              {h.confirm && <ItemAnswer item={h} />}
            </div>
            {h.state === "WITH" && !h.confirm && (
              <details key={h.seq}>
                <summary className="w-fit cursor-pointer font-semibold text-brand-700">Something is wrong<span className="sr-only"> with {h.tag}</span></summary>
                <ActionForm action={reportItem} className="mt-3">
                  <input type="hidden" name="id" value={h.id} /><input type="hidden" name="seq" value={h.seq} />
                  <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
                    <Field label="What is wrong"><select name="what" className="input" defaultValue="" required><option value="">Choose</option><option value="DAMAGED">It is damaged</option><option value="LOST">It is lost</option></select></Field>
                    <Field label="What happened"><input name="note" className="input" maxLength={500} autoComplete="off" required /></Field>
                  </div>
                  <div className="mt-4"><Submit className="btn-outline" pending="Sending…">Tell {h.desk}</Submit></div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
