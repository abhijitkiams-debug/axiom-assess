import Link from "@/components/Link";
import { isOneOf } from "@/lib/exit/words";
import { blanks, knownBlanks, PAY_BLANKS, PURPOSES, STARTERS, type Purpose } from "@/lib/offers/letter";
import { listTemplates } from "@/lib/offers/templates";
import { requireMover } from "@/lib/people/guard";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, fmtDate, PageHeader, Tabs } from "@/components/ui";
import { retireLetterTemplate, saveLetterTemplate } from "../../offer-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/offers/templates";
const EXAMPLE: Record<Purpose, string> = { OFFER: "Full-time offer", CONFIRMATION: "Confirmation letter", PROMOTION: "Promotion letter", LEAVING: "Relieving letter", GENERAL: "Proof of employment" };

export default async function LetterTemplates({ searchParams: s }: { searchParams: { edit?: string; for?: string; saved?: string } }) {
  await requireMover("LETTERS");
  const all = await listTemplates(null, true);
  const editing = all.find((t) => t.id === s.edit);
  const purpose: Purpose = editing?.purpose ?? (isOneOf(PURPOSES, s.for) ? s.for : "OFFER");
  return (
    <>
      <PageHeader title="Letter templates" subtitle="Write a letter once and use it again. Changing one never changes a letter already made." actions={<><Link href="/console/exits" className="btn-ghost">Exits</Link><Link href="/console/offers" className="btn-outline">Offers</Link></>} />
      {s.saved && !editing && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {!editing && <Tabs items={(Object.keys(PURPOSES) as Purpose[]).map((p) => ({ href: p === "OFFER" ? HERE : `${HERE}?for=${p}`, label: PURPOSES[p] }))} active={PURPOSES[purpose]} />}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <Card title={editing ? `Edit ${editing.name}` : "Add a template"}>
          <ActionForm key={editing?.id ?? `${purpose} ${all.length}`} action={saveLetterTemplate} className="space-y-4">
            {editing ? <input type="hidden" name="id" value={editing.id} /> : <input type="hidden" name="purpose" value={purpose} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={editing?.name} placeholder={EXAMPLE[purpose]} required /></Field>
            <Field label="Letter"><textarea name="body" className="input min-h-96 leading-relaxed" maxLength={20000} defaultValue={editing?.body ?? STARTERS[purpose]} required /></Field>
            <div className="space-y-1 text-sm text-ink-500">
              <p>Start a line with # to make it a heading. Leave an empty line between paragraphs.</p>
              <p>Filled in from {purpose === "OFFER" ? "the offer" : "their record"}: {knownBlanks(purpose).map((b) => `{{${b}}}`).join(", ")}.</p>
              {purpose === "OFFER" && <p>In a mandate, {PAY_BLANKS.map((b) => `{{${b}}}`).join(", ")} come from the salary recorded beside the offer. Elsewhere they are asked for.</p>}
              <p>Anything else in double braces, such as {purpose === "OFFER" ? "{{salary}}" : "{{conduct}}"}, is asked for when {purpose === "OFFER" ? "an offer" : "a letter"} is made.</p>
            </div>
            {purpose === "GENERAL" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="askable" value="1" defaultChecked={editing?.askable} /> People may ask for it</label>}
            <div className="flex gap-2"><Submit>{editing ? "Save" : "Add template"}</Submit>{editing && <Link href={HERE} className="btn-ghost">Cancel</Link>}</div>
          </ActionForm>
        </Card>
        {all.length === 0 ? <Empty title="No templates yet" body="The letter shown here is a start. Change it to yours, then add it." /> : (
          <Card title="Templates" pad={false}>
            <ul className="divide-y divide-ink-100">
              {all.map((t) => {
                const asks = blanks(t.body, knownBlanks(t.purpose));
                return (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="break-words font-medium text-ink-900">{t.name}</span>{t.retired && <Badge className="ml-2">Retired</Badge>}
                      <span className="block text-xs text-ink-500">{PURPOSES[t.purpose]}. Changed {fmtDate(t.updatedAt, false)}{asks.length > 0 && `. Asks for ${asks.join(", ")}`}{t.askable && ". People may ask for it"}</span>
                    </span>
                    <Link href={`${HERE}?edit=${t.id}`} className="btn-ghost btn-sm">Edit<span className="sr-only"> {t.name}</span></Link>
                    <ActionForm action={retireLetterTemplate} className="contents [&>div:empty]:hidden [&>div]:mt-0 [&>div]:basis-full">
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="retired" value={t.retired ? "0" : "1"} />
                      <Submit className="btn-outline btn-sm">{t.retired ? "Bring back" : "Retire"}<span className="sr-only"> {t.name}</span></Submit>
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
