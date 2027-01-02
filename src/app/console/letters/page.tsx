import Link from "@/components/Link";
import { isId, manages } from "@/lib/access";
import { prisma } from "@/lib/db";
import { AT_ONCE, findNumber, letterAsks, letterDrafts } from "@/lib/exit/requests";
import { listTemplates } from "@/lib/offers/templates";
import { listPeople, PAGE, type Viewer } from "@/lib/people/access";
import { FIELD_LABEL } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import LetterChoice from "@/components/LetterChoice";
import ManyLetters, { ReleaseAll } from "@/components/ManyLetters";
import { OfferUpload } from "@/components/OfferForm";
import Opened from "@/components/Opened";
import { Card, Empty, Facts, Field, fmtDate, PageHeader, Pager, pageOf, Tabs } from "@/components/ui";
import { releaseLetter, removeLetter } from "../exit-actions";
import { turnDownAsk } from "../letter-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Letters" };

const HERE = "/console/letters", ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm", LINK = "font-semibold text-brand-700 [overflow-wrap:anywhere] hover:underline";
const FILTERS = ["LEGAL_ENTITY", "LOCATION", "DEPARTMENT"] as const;
type Query = { tab?: string; ask?: string; no?: string; number?: string; q?: string; page?: string; saved?: string } & Partial<Record<(typeof FILTERS)[number], string>>;

/** Letters on request, for HR: what people asked for, one letter to several people, what waits to be released, and whether a number is ours. */
export default async function Letters({ searchParams: s }: { searchParams: Query }) {
  const { viewer, user } = await requirePeople("LETTERS", "SEE");
  const [asks, drafts] = await Promise.all([letterAsks(viewer), letterDrafts(viewer)]);
  const label = { asked: `Asked for (${asks.length})`, release: `To release (${drafts.length})`, several: "Write a letter", check: "Check a number" };
  const tabs = (Object.keys(label) as (keyof typeof label)[]).filter((k) => k !== "several" || manages(user, "LETTERS")), tab = tabs.find((k) => k === s.tab) ?? "asked";
  return (
    <>
      <PageHeader title="Letters" subtitle="Proof of employment and other letters about people who work here." actions={viewer.scope === "all" && <Link href="/console/offers/templates?for=GENERAL" className="btn-outline">Letter templates</Link>} />
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <Tabs items={tabs.map((k) => ({ href: k === "asked" ? HERE : `${HERE}?tab=${k}`, label: label[k] }))} active={label[tab]} />
      {tab === "asked" ? <Asked asks={asks} s={s} /> : tab === "release" ? <Drafts drafts={drafts} page={pageOf(s.page)} /> : tab === "several" ? <Several viewer={viewer} s={s} /> : <Check viewer={viewer} number={typeof s.number === "string" ? s.number.slice(0, 40).trim() : ""} />}
    </>
  );
}

async function Asked({ asks, s }: { asks: Awaited<ReturnType<typeof letterAsks>>; s: Query }) {
  if (!asks.length) return <Empty title="Nobody is waiting for a letter" body="Tick “People may ask for it” on a letter template, and they can ask under My documents." />;
  const making = asks.find((a) => a.id === s.ask), saying = asks.find((a) => a.id === s.no);
  const cancel = <Link href={HERE} className="btn-ghost btn-sm" scroll={false}>Cancel</Link>;
  return (
    <>
      {making && (
        <Opened key={making.id}>
          <Card title={`${making.template} for ${making.name}`} action={cancel} className="mb-6">
            {making.forWhom && <p className="mb-4 break-words text-sm text-ink-700">They need it for {making.forWhom}.</p>}
            <OfferUpload url="/api/employee-files" hidden={{ purpose: "GENERAL", ask: making.id }} button="Make letter" to={`${HERE}?saved=1`}>
              <LetterChoice templates={await listTemplates("GENERAL")} templateId={making.templateId} purpose="GENERAL" source="their record today" />
              <p className="mt-3 text-sm text-ink-500">Only HR sees it until you release it. Read it first.</p>
            </OfferUpload>
          </Card>
        </Opened>
      )}
      {saying && (
        <Opened key={saying.id}>
          <Card title={`Turn down ${saying.template} for ${saying.name}`} action={cancel} className="mb-6">
            <ActionForm action={turnDownAsk} className="space-y-4">
              <input type="hidden" name="id" value={saying.id} />
              <Field label="Why? They will read this."><textarea name="reason" className="input min-h-24" maxLength={500} required /></Field>
              <Submit>Turn down</Submit>
            </ActionForm>
          </Card>
        </Opened>
      )}
      <Card pad={false}>
        <ul className="divide-y divide-ink-100">
          {asks.map((a) => (
            <li key={a.id} className={ROW}>
              <span className="min-w-0 flex-1 basis-64">
                <span className="block break-words"><Link href={`/console/employees/${a.employeeId}`} className="font-semibold hover:underline">{a.name}</Link> <span className="text-ink-500">{a.number}</span></span>
                <span className="block break-words text-ink-700">{a.template}{a.forWhom && `, for ${a.forWhom}`}</span>
                <span className="text-ink-500">Asked {fmtDate(a.createdAt, false)}</span>
              </span>
              {a.fileId && a.file && <>
                <a href={`/api/employee-files/${a.fileId}`} className={LINK}>{a.file.name}</a>
                <ActionButton action={releaseLetter.bind(null, a.fileId)} className="btn-primary btn-sm" confirm={`Release ${a.file.name}? ${a.name} can open it from then on. This can’t be taken back.`}>Release<span className="sr-only"> {a.file.name}</span></ActionButton>
              </>}
              <Link href={`${HERE}?ask=${a.id}`} scroll={false} className={a.fileId ? "btn-ghost btn-sm" : "btn-primary btn-sm"}>{a.fileId ? "Make again" : "Make letter"}<span className="sr-only"> for {a.name}</span></Link>
              <Link href={`${HERE}?no=${a.id}`} scroll={false} className="btn-ghost btn-sm">Turn down<span className="sr-only"> {a.name}</span></Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Drafts({ drafts, page }: { drafts: Awaited<ReturnType<typeof letterDrafts>>; page: number }) {
  return (
    <>
      <ReleaseAll ids={drafts.map((f) => f.id)} />
      {drafts.length === 0 ? <Empty title="Nothing waits to be released" body="Letters you make are here until you have read and released them." /> : (
        <Card pad={false}>
          <ul className="divide-y divide-ink-100">
            {drafts.slice((page - 1) * PAGE, page * PAGE).map((f) => (
              <li key={f.id} className={ROW}>
                <span className="min-w-0 flex-1 basis-64"><a href={`/api/employee-files/${f.id}`} className={LINK}>{f.name}</a><span className="block text-ink-500">{[f.person, f.number && `No. ${f.number}`, fmtDate(f.createdAt, false)].filter(Boolean).join(" · ")}</span></span>
                <ActionButton action={releaseLetter.bind(null, f.id)} confirm={`Release ${f.name}? ${f.person} can open it from then on. This can’t be taken back.`}>Release<span className="sr-only"> {f.name}</span></ActionButton>
                <ActionButton action={removeLetter.bind(null, f.id)} confirm={`Remove ${f.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {f.name}</span></ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Pager page={page} total={drafts.length} size={PAGE} link={(n) => `${HERE}?tab=release&page=${n}`} />
    </>
  );
}

async function Several({ viewer, s }: { viewer: Viewer; s: Query }) {
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "";
  const chosen = Object.fromEntries(FILTERS.flatMap((k) => (isId(s[k]) ? [[k, s[k]]] : []))) as Partial<Record<(typeof FILTERS)[number], string>>;
  const [templates, items, ...pages] = await Promise.all([
    listTemplates("GENERAL"),
    prisma.orgItem.findMany({ where: { kind: { in: [...FILTERS] } }, orderBy: { name: "asc" }, select: { id: true, kind: true, name: true } }),
    ...Array.from({ length: AT_ONCE / PAGE }, (_, i) => listPeople(viewer, { asOf: viewer.today, q, status: "current", page: i + 1, ...chosen })),
  ]);
  if (!templates.length) return <Empty title="No template for this yet" body="A letter to people who work here starts from a template “On request”." action={viewer.scope === "all" && <Link href="/console/offers/templates?for=GENERAL" className="btn-primary">Write the template</Link>} />;
  const rows = pages.flatMap((p) => p.rows), { total } = pages[0];
  return (
    <>
      <form className="card mb-6 grid grid-cols-2 items-end gap-3 p-4 lg:grid-cols-[1.6fr_repeat(3,1fr)_auto] max-lg:[&>*:nth-child(2)]:col-span-2">
        <input type="hidden" name="tab" value="several" />
        <Field label="Search"><input name="q" type="search" defaultValue={q} className="input" placeholder="Name, number or email" maxLength={120} /></Field>
        {FILTERS.map((k) => <Field key={k} label={FIELD_LABEL[k]}><select name={k} defaultValue={chosen[k] ?? ""} className="input"><option value="">Any</option>{items.filter((i) => i.kind === k).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>)}
        <button className="btn-dark">Show</button>
      </form>
      {total > rows.length && <p className="mb-4 text-sm text-ink-700">These are the first {AT_ONCE} of {total.toLocaleString("en-IN")}. Narrow the list to reach the others.</p>}
      {rows.length === 0 ? <Empty title="Nobody matches" action={<Link href={`${HERE}?tab=several`} className="btn-outline">Clear filters</Link>} /> : (
        <ManyLetters key={JSON.stringify([q, chosen])} templates={templates.map(({ id, name, body }) => ({ id, name, body }))} choices={rows.map(({ id, name, number }) => ({ id, name, number }))} />
      )}
    </>
  );
}

async function Check({ viewer, number }: { viewer: Viewer; number: string }) {
  const f = number ? await findNumber(viewer, number) : null;
  return (
    <div className="max-w-xl space-y-6">
      <form role="search" className="flex items-end gap-2">
        <input type="hidden" name="tab" value="check" />
        <div className="min-w-0 flex-1"><Field label="Number on the letter"><input name="number" className="input" defaultValue={number} placeholder={`${viewer.today.slice(0, 4)}-00042`} maxLength={40} autoComplete="off" required /></Field></div>
        <button className="btn-dark">Check</button>
      </form>
      {number && !f && <Empty title="No such letter" body="No letter with this number exists among the people you look after." />}
      {f && (
        <Card title={f.releasedAt && f.stands ? "This number is ours" : "This letter doesn’t count"} action={f.opens && <a href={`/api/employee-files/${f.id}`} className="btn-outline btn-sm">Open</a>}>
          <Facts rows={[["For", <Link key="p" href={`/console/employees/${f.employeeId}`} className="hover:underline">{f.person}</Link>], ["Letter", f.name], ["Made", fmtDate(f.madeAt, false)], ["Released", f.releasedAt ? fmtDate(f.releasedAt, false) : "Not yet"]]} />
          <p className="mt-4 text-sm text-ink-500">{f.stands ? "Open it and compare. A real number can be put on a changed letter." : "The exit it was written for was cancelled."}</p>
        </Card>
      )}
    </div>
  );
}
