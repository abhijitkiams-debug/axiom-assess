import Link from "@/components/Link";
import { manages } from "@/lib/access";
import { prisma } from "@/lib/db";
import { listDesks, MAX_DETAILS } from "@/lib/desks/desks";
import { managerChoices } from "@/lib/people/access";
import { requireMover } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { ManagerList } from "@/components/EmployeeFields";
import Opened from "@/components/Opened";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { addMember, dropDesk, dropHelpKind, dropKind, dropMember, keepDesk, keepHelpKind, keepKind, makeLead } from "../asset-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Desks" };

const HERE = "/console/desks";

/** Desks, who is on them, and the kinds of item each looks after (FR-B1, FR-B2). One form at a time, opened above the list. */
export default async function Desks({ searchParams }: { searchParams: { do?: string; desk?: string; kind?: string; saved?: string } }) {
  const { viewer, user } = await requireMover("ASSETS", "SEE"), s = manages(user, "ASSETS") ? searchParams : {};
  const desks = await listDesks(viewer), desk = desks.find((d) => d.id === s.desk), kind = desks.flatMap((d) => d.kinds).find((k) => k.id === s.kind), ask = desks.flatMap((d) => d.helpKinds).find((k) => k.id === s.kind);
  const form = s.do === "desk" ? await deskForm() : s.do === "kind" && (desk || kind) ? kindForm() : s.do === "person" && desk ? await personForm() : s.do === "question" && (desk || ask) ? questionForm() : null;
  const go = (q: Record<string, string>, label: React.ReactNode, className = "btn-ghost btn-sm") => <Link href={`${HERE}?${new URLSearchParams(q)}`} scroll={false} className={className}>{label}</Link>;
  return (
    <>
      <PageHeader title="Desks" subtitle="A desk is a named team that looks after kinds of item and answers kinds of question. Its people see those, and nothing else on anyone’s record." actions={<><Link href="/console/assets" className="btn-ghost">Assets</Link><Link href="/console/desks/questions" className="btn-ghost">Questions</Link>{desks.length > 0 && go({ do: "desk" }, "New desk", "btn-primary")}</>} />
      {s.saved && !s.do && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {form && <Opened key={`${s.do} ${s.desk ?? ""} ${s.kind ?? ""}`}><Card title={form.title} action={<Link href={HERE} scroll={false} className="btn-ghost btn-sm">Cancel</Link>} className="mb-6">{form.body}</Card></Opened>}
      {desks.length === 0 ? !form && <Empty title="No desks yet" body="Start with the one that hands out laptops." action={go({ do: "desk" }, "New desk", "btn-primary")} /> : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {desks.map((d) => (
            <Card key={d.id} title={d.name} action={<span className="flex gap-1">{go({ do: "desk", desk: d.id }, <>Edit<span className="sr-only"> {d.name}</span></>)}{!d.kinds.length && !d.helpKinds.length && <ActionButton action={dropDesk.bind(null, d.id)} confirm={`Remove the desk ${d.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {d.name}</span></ActionButton>}</span>} pad={false}>
              <p className="px-5 pt-4 text-sm text-ink-500">{d.location ? `Counts working days as in ${d.location}.` : "Counts working days as for everyone."}{d.lettersWait && " Leaving letters wait until its items are back."}</p>
              <h3 className="px-5 pt-5 text-sm font-semibold text-ink-800">People</h3>
              <ul className="divide-y divide-ink-100">
                {d.members.map((m) => (
                  <li key={m.employeeId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-40"><span className="block break-words font-medium text-ink-900">{m.name}</span><span className="text-ink-500">{m.number}</span></span>
                    {m.lead && <Badge tone="brand">Lead</Badge>}
                    {!m.counts && <Badge tone="amber">Can’t sign in today</Badge>}
                    {!m.lead && <ActionButton action={makeLead.bind(null, d.id, m.employeeId)} className="btn-ghost btn-sm">Make lead<span className="sr-only">: {m.name}</span></ActionButton>}
                    <ActionButton action={dropMember.bind(null, d.id, m.employeeId)} confirm={`Take ${m.name} off ${d.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {m.name}</span></ActionButton>
                  </li>
                ))}
                {!d.members.length && <li className="px-5 py-3 text-sm text-ink-500">Nobody yet. Until then HR does its work.</li>}
              </ul>
              <div className="px-5 pb-4 pt-1">{go({ do: "person", desk: d.id }, <>Add a person<span className="sr-only"> to {d.name}</span></>, "btn-outline btn-sm")}</div>
              <h3 className="border-t border-ink-100 px-5 pt-5 text-sm font-semibold text-ink-800">Kinds of item</h3>
              <ul className="divide-y divide-ink-100">
                {d.kinds.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-40"><span className="block break-words font-medium text-ink-900">{k.name}</span><span className="block break-words text-ink-500">{[`${k.items.toLocaleString("en-IN")} ${k.items === 1 ? "item" : "items"}`, ...k.details.map((x) => x.name)].join(" · ")}</span></span>
                    {go({ do: "kind", kind: k.id }, <>Edit<span className="sr-only"> {k.name}</span></>)}
                    {!k.items && <ActionButton action={dropKind.bind(null, k.id)} confirm={`Remove the kind ${k.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {k.name}</span></ActionButton>}
                  </li>
                ))}
                {!d.kinds.length && <li className="px-5 py-3 text-sm text-ink-500">None yet.</li>}
              </ul>
              <div className="px-5 pb-4 pt-1">{go({ do: "kind", desk: d.id }, <>Add a kind of item<span className="sr-only"> to {d.name}</span></>, "btn-outline btn-sm")}</div>
              <h3 className="border-t border-ink-100 px-5 pt-5 text-sm font-semibold text-ink-800">Kinds of question</h3>
              <ul className="divide-y divide-ink-100">
                {d.helpKinds.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-40"><span className="block break-words font-medium text-ink-900">{k.name}</span><span className="block break-words text-ink-500">{k.offered ? `${k.days} working ${k.days === 1 ? "day" : "days"}, ${k.first ? `${k.first} first` : "the lead first"}` : "Can’t be asked any more"}</span></span>
                    {k.private && <Badge tone="amber">Private</Badge>}
                    {go({ do: "question", kind: k.id }, <>{k.offered ? "Edit" : "Offer again"}<span className="sr-only"> {k.name}</span></>)}
                    {(k.offered || !k.questions) && <ActionButton action={dropHelpKind.bind(null, k.id)} confirm={k.questions ? `Take ${k.name} off the list? Questions already asked stay with ${d.name}.` : `Remove the kind ${k.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {k.name}</span></ActionButton>}
                  </li>
                ))}
                {!d.helpKinds.length && <li className="px-5 py-3 text-sm text-ink-500">None yet. People can ask this desk once it has one.</li>}
              </ul>
              <div className="px-5 pb-5 pt-1">{go({ do: "question", desk: d.id }, <>Add a kind of question<span className="sr-only"> to {d.name}</span></>, "btn-outline btn-sm")}</div>
            </Card>
          ))}
        </div>
      )}
    </>
  );

  function questionForm() {
    const at = desks.find((d) => d.helpKinds.some((k) => k.id === ask?.id)) ?? desk!;
    return { title: ask ? `${ask.offered ? "Edit" : "Offer again"}: ${ask.name}` : `Add a kind of question to ${at.name}`, body: (
      <ActionForm action={keepHelpKind}>
        {ask && <input type="hidden" name="id" value={ask.id} />}<input type="hidden" name="deskId" value={at.id} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Name"><input name="name" className="input" maxLength={100} defaultValue={ask?.name} placeholder="Payslips" autoComplete="off" required /></Field>
          <Field label="Working days to answer"><input name="days" type="number" min={1} max={30} className="input" defaultValue={ask?.days ?? 2} required /></Field>
          <Field label="Who gets it first"><select name="firstId" className="input" defaultValue={ask?.firstId ?? ""}><option value="">Whoever leads the desk</option>{at.members.map((m) => <option key={m.employeeId} value={m.employeeId}>{m.name}</option>)}</select></Field>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" name="private" value="1" defaultChecked={ask?.private} className="mt-0.5 h-4 w-4 accent-brand-600" /> Always private: only who answers it and who leads the desk can read it, not the rest of the desk, not HR.</label>
        <p className="mt-3 text-sm text-ink-500">A change counts for questions asked from now on.</p>
        <div className="mt-5"><Submit>{ask ? "Save kind" : "Add kind"}</Submit></div>
      </ActionForm>
    ) };
  }
  async function deskForm() {
    const places = await prisma.orgItem.findMany({ where: { kind: "LOCATION", OR: [{ retiredOn: null }, { id: desk?.locationId ?? "" }] }, orderBy: { name: "asc" }, select: { id: true, name: true } });
    return { title: desk ? `Edit ${desk.name}` : "New desk", body: (
      <ActionForm action={keepDesk}>
        {desk && <input type="hidden" name="id" value={desk.id} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input name="name" className="input" maxLength={100} defaultValue={desk?.name} placeholder="IT" autoComplete="off" required /></Field>
          <Field label="Counts working days as in"><select name="locationId" className="input" defaultValue={desk?.locationId ?? ""}><option value="">Everyone</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" name="lettersWait" value="1" defaultChecked={desk?.lettersWait} className="mt-0.5 h-4 w-4 accent-brand-600" /> When someone leaves, their letters wait until this desk has its items back. HR can still release them with a reason.</label>
        <div className="mt-5"><Submit>{desk ? "Save desk" : "Add desk"}</Submit></div>
      </ActionForm>
    ) };
  }
  async function personForm() {
    return { title: `Add a person to ${desk!.name}`, body: (
      <ActionForm action={addMember}>
        <input type="hidden" name="deskId" value={desk!.id} /><ManagerList people={await managerChoices(viewer)} />
        <Field label="Person"><input name="person" list="managers" className="input max-w-md" placeholder="Type a name or number" autoComplete="off" required /></Field>
        {desk!.members.length > 0 && <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="lead" value="1" className="h-4 w-4 accent-brand-600" /> They lead this desk</label>}
        <p className="mt-3 text-sm text-ink-500">They see the name, number, job, location and work email of whoever has this desk’s items, and the last day of someone who leaves.</p>
        <div className="mt-5"><Submit>Add person</Submit></div>
      </ActionForm>
    ) };
  }
  function kindForm() {
    const details = kind?.details ?? [], rows = Math.min(MAX_DETAILS, details.length + 3), at = desks.find((d) => d.kinds.some((k) => k.id === kind?.id))?.id ?? desk!.id;
    return { title: kind ? `Edit ${kind.name}` : "Add a kind of item", body: (
      <ActionForm action={keepKind}>
        {kind && <input type="hidden" name="id" value={kind.id} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input name="name" className="input" maxLength={100} defaultValue={kind?.name} placeholder="Laptop" autoComplete="off" required /></Field>
          <Field label="Desk"><select name="deskId" className="input" defaultValue={at}>{desks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        </div>
        <fieldset className="mt-5">
          <legend className="label">Details to fill in for each one</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: rows }, (_, i) => <div key={i}>{details[i] && <input type="hidden" name={`detail id ${i}`} value={details[i].id} />}<input name={`detail name ${i}`} aria-label={`Detail ${i + 1}`} className="input" maxLength={100} defaultValue={details[i]?.name} placeholder={["Serial number", "Model"][i]} autoComplete="off" /></div>)}
          </div>
        </fieldset>
        <p className="mt-3 text-sm text-ink-500">Every item also has a tag and a location. Leave a box empty to take that detail off.</p>
        <div className="mt-5"><Submit>{kind ? "Save kind" : "Add kind"}</Submit></div>
      </ActionForm>
    ) };
  }
}
