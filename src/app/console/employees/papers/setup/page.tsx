import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { companyId, prisma } from "@/lib/db";
import { MORE, MORE_KEYS } from "@/lib/people/more-details";
import { NEED, PAPER_GROUPS, staffPapers, suggestedWords, type StaffAsk } from "@/lib/people/paper-list";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Field, PageHeader } from "@/components/ui";
import { saveFurtherDetails, saveStaffPaperAsk, saveStaffPaperWords, switchStaffPapers } from "../../../paper-setup-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "What we ask for" };

/** Which papers and private details the company asks its employees for (employee-profile FR-8, FR-9, FR-13). */
export default async function PaperSetupPage() {
  await requireRole("SUPER_ADMIN");
  const [now, company] = await Promise.all([staffPapers(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })]);
  return (
    <>
      <PageHeader title="What we ask for" subtitle="The papers and private details you keep of every employee." actions={<Link href={now.on ? "/console/employees/papers" : "/console/employees"} className="btn-outline">{now.on ? "Papers" : "Employees"}</Link>} />
      <div className="space-y-6">
        <Card title="Papers">
          <p className="mb-4 max-w-prose text-sm text-ink-700">{now.on ? "On. Each employee agrees to your words, then sends their papers from their own page. HR can add them too." : "Off. Nobody is asked for a paper. Once on, each employee agrees to your words, then sends their papers from their own page."}</p>
          <ActionForm action={saveStaffPaperWords} className="space-y-4">
            <Field label="What people agree to" hint="Have your lawyer check it, and fill in what stands in brackets."><textarea name="words" className="input min-h-56" required maxLength={3000} defaultValue={now.text || suggestedWords(company.name)} /></Field>
            <Field label="Months papers are kept after someone’s last day" hint="What they wrote under About goes on the same day."><input name="months" type="number" inputMode="numeric" min={1} max={120} required className="input max-w-32" defaultValue={now.months ?? ""} /></Field>
            <Submit className="btn-outline">Save</Submit>
          </ActionForm>
          <div className="mt-5 border-t border-ink-100 pt-5">
            <ActionForm action={switchStaffPapers}>
              <input type="hidden" name="on" value={now.on ? "no" : "yes"} />
              {!now.on && !now.text && <p className="mb-3 text-sm text-ink-700">Save the words and the months first.</p>}
              <Submit className={now.on ? "btn-outline" : "btn-primary"} disabled={!now.on && !now.text} confirm={now.on ? "Switch papers off? Nobody can send one until they are on again. Nothing is deleted before its day." : "Switch papers on? Everybody who works here is asked for theirs."}>{now.on ? "Switch papers off" : "Switch papers on"}</Submit>
            </ActionForm>
          </div>
        </Card>
        <Card title={`Papers to ask for (${now.list.filter((a) => a.need !== "OFF").length})`} pad={false}>
          <ul className="divide-y divide-ink-100">
            {now.list.map((a) => <li key={a.id} className="px-5 py-3 text-sm"><details><summary className="cursor-pointer break-words"><span className="font-semibold">{a.name}</span> <span className="text-ink-500">{NEED[a.need]}</span></summary><Ask a={a} /></details></li>)}
          </ul>
          <details className="border-t border-ink-100 px-5 py-4 text-sm"><summary className="w-fit cursor-pointer font-semibold text-brand-700">Add a paper</summary><Ask /></details>
        </Card>
        <Card title="Further private details">
          <p className="mb-4 max-w-prose text-sm text-ink-700">Ask only for what you need. Each one you tick is shown under Private details, and nobody has to fill it in.</p>
          <ActionForm action={saveFurtherDetails}>
            <fieldset><legend className="sr-only">Details to ask for</legend>
              <div className="grid gap-3 sm:grid-cols-2">{MORE_KEYS.map((k) => <label key={k} className="flex items-center gap-3 text-sm"><input type="checkbox" name={k} defaultChecked={now.more.includes(k)} className="h-4 w-4 shrink-0 accent-brand-600" />{MORE[k].label}</label>)}</div>
            </fieldset>
            {!now.months && <p className="mt-5 text-sm text-ink-700">Save the words and the months under Papers first. These details go on the same day.</p>}
            <div className="mt-5"><Submit className="btn-outline" disabled={!now.months}>Save</Submit></div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

function Ask({ a }: { a?: StaffAsk }) {
  return (
    <ActionForm action={saveStaffPaperAsk} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={a?.id ?? ""} />
      <Field label="Name"><input name="name" className="input" required maxLength={80} defaultValue={a?.name} autoComplete="off" /></Field>
      <Field label="Why you ask for it" hint="The person reads this."><input name="why" className="input" required maxLength={200} defaultValue={a?.why} autoComplete="off" /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Do they have to hand it in?"><select name="need" className="input" required defaultValue={a?.need ?? "REQUIRED"}>{Object.entries(NEED).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
        <Field label="Where it stands"><select name="group" className="input" required defaultValue={a?.group ?? "identity"}>{Object.entries(PAPER_GROUPS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
      </div>
      <Submit className="btn-outline btn-sm">{a ? "Save" : "Add"}</Submit>
    </ActionForm>
  );
}
