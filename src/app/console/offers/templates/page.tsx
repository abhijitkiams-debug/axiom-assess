import Link from "next/link";
import { blanks, STARTER, TERM_BLANKS } from "@/lib/offers/letter";
import { listTemplates } from "@/lib/offers/templates";
import { requireMover } from "@/lib/people/guard";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { retireLetterTemplate, saveLetterTemplate } from "../../offer-actions";

export const dynamic = "force-dynamic";

export default async function LetterTemplates({ searchParams: s }: { searchParams: { edit?: string; saved?: string } }) {
  await requireMover();
  const all = await listTemplates(true);
  const editing = all.find((t) => t.id === s.edit);
  return (
    <>
      <PageHeader title="Letter templates" subtitle="Write a letter once and use it for every offer. Changing one never changes a letter already made." actions={<Link href="/console/offers" className="btn-outline">Offers</Link>} />
      {s.saved && !editing && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <Card title={editing ? `Edit ${editing.name}` : "Add a template"}>
          <ActionForm key={editing?.id ?? all.length} action={saveLetterTemplate} className="space-y-4">
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={editing?.name} placeholder="Full-time offer" required /></Field>
            <Field label="Letter"><textarea name="body" className="input min-h-96 leading-relaxed" maxLength={20000} defaultValue={editing?.body ?? STARTER} required /></Field>
            <div className="space-y-1 text-sm text-ink-500">
              <p>Start a line with # to make it a heading. Leave an empty line between paragraphs.</p>
              <p>Filled in from the offer: {TERM_BLANKS.map((b) => `{{${b}}}`).join(", ")}.</p>
              <p>Anything else in double braces, such as {"{{salary}}"}, is asked for when an offer is made.</p>
            </div>
            <div className="flex gap-2"><Submit>{editing ? "Save" : "Add template"}</Submit>{editing && <Link href="/console/offers/templates" className="btn-ghost">Cancel</Link>}</div>
          </ActionForm>
        </Card>
        {all.length === 0 ? <Empty title="No templates yet" body="The letter shown here is a start. Change it to yours, then add it." /> : (
          <Card title="Templates" pad={false}>
            <ul className="divide-y divide-ink-100">
              {all.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="break-words font-medium text-ink-900">{t.name}</span>{t.retired && <Badge className="ml-2">Retired</Badge>}
                    <span className="block text-xs text-ink-500">Changed {fmtDate(t.updatedAt, false)}{blanks(t.body).length > 0 && `. Asks for ${blanks(t.body).join(", ")}`}</span>
                  </span>
                  <Link href={`/console/offers/templates?edit=${t.id}`} className="btn-ghost btn-sm">Edit<span className="sr-only"> {t.name}</span></Link>
                  <ActionForm action={retireLetterTemplate} className="contents [&>div:empty]:hidden [&>div]:mt-0 [&>div]:basis-full">
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="retired" value={t.retired ? "0" : "1"} />
                    <Submit className="btn-outline btn-sm">{t.retired ? "Bring back" : "Retire"}<span className="sr-only"> {t.name}</span></Submit>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
