import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { fieldLists } from "@/lib/field/lists";
import { codeOf } from "@/lib/field/mandates";
import { lookAt, packsOf, pickFrom, type Look, type Made } from "@/lib/field/packs";
import { showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "@/components/forms";
import { Badge, Card, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { makeAuditPack } from "../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit packs" };

const n = (x: number, one: string, many = `${one}s`) => `${x.toLocaleString("en-IN")} ${x === 1 ? one : many}`;
const size = (bytes: number) => `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString("en-IN")} MB`;

/** Everyone's papers for a lender's audit: pick, look, download (field-hiring FR-B6). */
export default async function Packs({ searchParams: s }: { searchParams: { pick?: string; made?: string } }) {
  const u = await requireRole(...HIRING_ROLES), made = await packsOf(u);
  if (!made) notFound();
  const pick = typeof s.pick === "string" ? s.pick : "", by = pickFrom(pick), [look, items] = await Promise.all([by && lookAt(u, by), fieldLists()]);
  const Of = ({ kind, as, label }: { kind: string; as: string; label: string }) => <optgroup label={label}>{items.filter((i) => i.kind === kind).map((i) => <option key={i.id} value={`${as}:${i.id}`}>{i.name}</option>)}</optgroup>;
  return (
    <>
      <PageHeader kicker={<Link href="/console/mandates/papers" className="hover:underline">Papers</Link>} title="Audit packs" subtitle="The accepted papers of everyone who works for a lender or in a state today. One folder for each person, and a list." />
      {s.made && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">The pack is made. Download it below.</p>}
      <form className="mb-6 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-80"><Field label="Lender or state"><select key={pick} name="pick" className="input" required defaultValue={pick.startsWith("person:") ? "" : pick}><option value="">Choose</option><Of kind="LENDER" as="lender" label="Lenders" /><Of kind="STATE" as="state" label="States" /></select></Field></div>
        <button className="btn-dark">Look</button>
      </form>
      {look && <Before look={look} pick={pick} />}
      {made.length > 0 ? <Card title="Packs made" pad={false}><ul className="divide-y divide-ink-100">{made.map((m) => <One key={m.id} m={m} />)}</ul></Card> : !look && <Empty title="No packs yet" body="Choose a lender or a state to see who is complete. For one person, start on their page." />}
    </>
  );
}

function Before({ look, pick }: { look: Look; pick: string }) {
  const open = look.people.filter((p) => p.missing.length), whole = look.people.length - open.length;
  const What = ({ of }: { of: Look["all"] }) => <span className="block text-ink-500">{of.files ? `${n(of.people, "person", "people")}, ${n(of.files, "paper")}, ${size(of.bytes)}, ${of.parts === 1 ? "one download" : `${of.parts} downloads`}` : "No papers"}</span>;
  if (!look.people.length) return <div className="mb-6"><Empty title="Nobody for a pack" body={look.hidden ? `${n(look.hidden, "person works", "people work")} there today, in a place you don’t look after.` : "Nobody from these mandates works here today."} /></div>;
  return (
    <div className="mb-6 grid items-start gap-6 xl:grid-cols-[1fr_360px]">
      <Card title={`${whole} of ${look.people.length} complete`} pad={false}>
        {look.hidden > 0 && <p className="border-b border-ink-100 bg-amber-50 px-5 py-3 text-sm text-ink-900">{n(look.hidden, "more person works", "more people work")} there, in a place you don’t look after. They won’t be in the pack.</p>}
        <ul className="relative max-h-[32rem] divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Who is in it">
          {[...open, ...look.people.filter((p) => !p.missing.length)].map((p) => (
            <li key={p.applicationId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1 basis-56 break-words"><span className="font-semibold text-ink-900">{p.name}</span> <span className="text-ink-500">{p.employee}, {codeOf(p.number)}, {p.lender}, {p.city}</span>{p.missing.length > 0 && <span className="block text-ink-700">Missing: {p.missing.join(", ")}</span>}{p.expires.length > 0 && <span className="block text-ink-500">{p.expires.map((e) => `${e.name} until ${showDay(e.on)}`).join(", ")}</span>}</span>
              {p.missing.length ? <Badge tone="amber">Not complete</Badge> : <Badge tone="green">Complete</Badge>}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Make the pack">
        {look.all.files === 0 ? <p className="text-sm text-ink-700">Nobody here has an accepted paper yet.</p> : (
          <ActionForm action={makeAuditPack} className="space-y-4">
            <input type="hidden" name="pick" value={pick} /><input type="hidden" name="id" value={randomUUID()} />
            <Field label="Who it is for" hint="It is kept with the pack, and in the log."><input name="forWhom" className="input" required maxLength={200} placeholder="The lender’s yearly audit" autoComplete="off" /></Field>
            <fieldset className="space-y-3 text-sm">
              <legend className="label">Who is in it</legend>
              <label className="flex items-start gap-3"><input type="radio" name="which" value="complete" defaultChecked={whole > 0} disabled={!whole} required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span>Only who is complete<What of={look.complete} /></span></label>
              <label className="flex items-start gap-3"><input type="radio" name="which" value="all" defaultChecked={!whole} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span>Everyone, with what there is<What of={look.all} /></span></label>
            </fieldset>
            <Submit pending="Making…">Make the pack</Submit>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}

const One = ({ m }: { m: Made }) => (
  <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-sm">
    <span className="min-w-0 flex-1 basis-64"><span className="block break-words font-semibold text-ink-900">{m.what}</span><span className="break-words text-ink-500">For {m.forWhom}. {n(m.people, "person", "people")}{m.onlyComplete ? ", all complete" : ""}, {n(m.files, "paper")}. {fmtDate(m.at)}{!m.mine && `, by ${m.by ?? "someone who has left"}`}</span></span>
    {m.mine ? <span className="flex flex-wrap gap-2">{Array.from({ length: m.parts }, (_, i) => <a key={i} href={`/api/packs/${m.id}?part=${i + 1}`} className="btn-outline btn-sm">{m.parts === 1 ? "Download" : `Part ${i + 1}`}<span className="sr-only"> {m.what}, for {m.forWhom}</span></a>)}</span> : <span className="text-ink-500">Only who made it can download it</span>}
  </li>
);
