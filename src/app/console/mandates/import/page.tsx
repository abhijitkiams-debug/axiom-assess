import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { COLUMNS, listMandateImports, mandateImport, neverRead, previewMandates, type Skipped } from "@/lib/field/import";
import { MANDATE_KINDS } from "@/lib/field/lists";
import { fieldOn } from "@/lib/field/reach";
import { companyToday, structureChoices } from "@/lib/people/access";
import type { Actor } from "@/lib/people/changes";
import { showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import FromTop from "@/components/FromTop";
import { Badge, Card, cx, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { addUnknownNames, bringInMandates, cancelMandateImport, matchMandateColumns, undoMandateImport, uploadMandates } from "../../mandate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import mandates" };

const HERE = "/console/mandates/import";
const STEP: Record<string, string> = { MATCH: "Match the columns", PREVIEW: "Look it over", DONE: "Imported", UNDONE: "Undone" };
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const SHOWN = 100;
const mandates = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "mandate" : "mandates"}`;
type Import = NonNullable<Awaited<ReturnType<typeof mandateImport>>>;

/** Mandates from a sheet (field-hiring FR-A3): upload, match, look it over, confirm, undo. */
export default async function ImportMandates({ searchParams: s }: { searchParams: { id?: string } }) {
  const u = await requireRole(...HIRING_ROLES);
  if (!(await fieldOn())) redirect("/console/mandates");
  if (!s.id) return <Start />;
  const b = await mandateImport(s.id), today = await companyToday();
  if (!b || !(b.status in STEP)) notFound();
  const open = b.status === "MATCH" || b.status === "PREVIEW";
  return (
    <>
      <FromTop step={b.status} />
      <PageHeader title={STEP[b.status]} subtitle={<span className="break-words">{b.name}</span>}
        actions={<><Link href="/console/mandates" className="btn-ghost">Mandates</Link>{open && <ActionButton action={cancelMandateImport.bind(null, b.id)} className="btn-outline" confirm="Cancel this import? The uploaded file is deleted and nothing changes.">Cancel import</ActionButton>}</>} />
      {b.status === "MATCH" ? <Match b={b} today={today} /> : b.status === "PREVIEW" ? <Preview id={b.id} actor={{ id: u.id, today }} /> : <Done b={b} />}
    </>
  );
}

async function Start() {
  const past = await listMandateImports();
  return (
    <>
      <PageHeader title="Import mandates" subtitle="Bring in the sheet you have. You see everything before it is saved, and you can undo it." actions={<Link href="/console/mandates" className="btn-ghost">Mandates</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Upload a file">
          <ActionForm action={uploadMandates} className="space-y-5">
            <Field label="Excel or CSV file" hint="One row for each city and lender. Up to 2,000 rows and 5 MB.">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            </Field>
            <Submit pending="Reading the file…">Upload</Submit>
          </ActionForm>
        </Card>
        <Card title="Good to know">
          <ul className="space-y-3 text-sm text-ink-700">
            <li>Each row needs a lender, a city, how many people, and a target date.</li>
            <li>Lenders and cities you don’t have yet can be added when you look it over.</li>
            <li>The file is kept encrypted, and deleted once you confirm or cancel, or after 7 days.</li>
          </ul>
        </Card>
      </div>
      {past.length > 0 && (
        <Card title="Imports" className="mt-6" pad={false}>
          <ul className="divide-y divide-ink-100">
            {past.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <Link href={`${HERE}?id=${b.id}`} className="min-w-0 break-words font-semibold hover:underline">{b.name}</Link>
                <span className="flex items-center gap-3 text-xs text-ink-500">{fmtDate(b.createdAt)}<Badge tone={b.status === "DONE" ? "green" : b.status === "UNDONE" ? "gray" : "amber"}>{b.status === "DONE" ? "Imported" : b.status === "UNDONE" ? "Undone" : "Not finished"}</Badge></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

async function Match({ b, today }: { b: Import; today: string }) {
  const places = await structureChoices();
  const Structure = ({ name, label, kind }: { name: string; label: string; kind: "LEGAL_ENTITY" | "LOCATION" }) => <Field label={label}><select name={name} className="input" required defaultValue={places[kind]?.length === 1 ? places[kind][0].id : ""}><option value="">Choose</option>{places[kind]?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>;
  return (
    <ActionForm action={matchMandateColumns}>
      <input type="hidden" name="id" value={b.id} />
      <Card title={`${b.rows.toLocaleString("en-IN")} ${b.rows === 1 ? "row" : "rows"}`} pad={false}>
        <table className="table block md:table">
          <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">In the file</th><th scope="col">For example</th><th scope="col">Goes to</th></tr></thead>
          <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
            {b.headings.map((h, i) => (h || b.samples[i].length > 0) && (
              <tr key={i} className={ROW}>
                <td className={cx(CELL, "break-words font-semibold")}>{h || `Column ${i + 1}`}</td>
                <td className={cx(CELL, "break-words text-ink-500")}>{neverRead(h) ? "Not shown: pay, bank or ID details" : b.samples[i].join(", ") || "Empty"}</td>
                <td className={cx(CELL, "md:w-64")}>
                  {neverRead(h) ? <span className="text-ink-500">Always skipped</span> : (
                    <select name={`column ${i}`} defaultValue={b.columns[i]} aria-label={`${h || `Column ${i + 1}`} goes to`} className="input">
                      <option value="">Skip this column</option>{Object.entries(COLUMNS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="For the whole file" className="mt-6">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="For, if no column says it"><select name="kind" className="input" defaultValue=""><option value="">A column says it</option>{Object.entries(MANDATE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Structure name="entityId" label="Legal entity they join" kind="LEGAL_ENTITY" />
          <Structure name="locationId" label="Our location, if a row doesn’t say" kind="LOCATION" />
          <Field label="Dates are written"><select name="order" className="input" defaultValue={b.order}><option value="dmy">Day first: 31/12/2026</option><option value="mdy">Month first: 12/31/2026</option></select></Field>
          <Field label="Open date, if a row doesn’t say"><input type="date" name="openOn" max={today} defaultValue={today} className="input" required /></Field>
        </div>
      </Card>
      <div className="mt-6"><Submit pending="Working it out…">Continue</Submit></div>
    </ActionForm>
  );
}

const LeftOut = ({ rows }: { rows: Skipped[] }) => (
  <Card title={`${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "row is" : "rows are"} left out`} pad={false}>
    <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Rows left out">{rows.map((r) => <li key={r.row} className="break-words px-5 py-3 text-sm"><span className="font-semibold">Row {r.row}{r.what && `, ${r.what}`}</span>: {r.why}</li>)}</ul>
  </Card>
);

async function Preview({ id, actor }: { id: string; actor: Actor }) {
  const { good, bad, unknown, digest } = await previewMandates(actor, id), names = [...unknown.lenders, ...unknown.cities.map((c) => `${c.name} (${c.state})`)];
  return (
    <div className="space-y-6">
      {names.length > 0 && (
        <Card title="Not on your lists yet">
          <p className="break-words text-sm text-ink-700">{names.join(", ")}. Add them only if they are spelled right; otherwise correct the sheet and start again.</p>
          <div className="mt-4"><ActionButton action={addUnknownNames.bind(null, id)} className="btn-outline">Add {names.length === 1 ? "it" : `all ${names.length}`} to the lists</ActionButton></div>
        </Card>
      )}
      {bad.length > 0 && <LeftOut rows={bad} />}
      {good.length === 0 ? <Empty title="Nothing to bring in yet" body="Every row has a problem. See the reasons above." /> : (
        <>
          <Card title={`${mandates(good.length)}, ${good.reduce((n, g) => n + g.places, 0).toLocaleString("en-IN")} people`} pad={false}>
            <table className="table block md:table">
              <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Mandate</th><th scope="col">People</th><th scope="col">Assignee</th><th scope="col">Our location</th><th scope="col">Target</th></tr></thead>
              <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                {good.slice(0, SHOWN).map((g) => (
                  <tr key={g.row} className={ROW}>
                    <td className={CELL}><span className="break-words font-semibold">{g.lender}, {g.city}</span><div className="break-words text-xs text-ink-500">{MANDATE_KINDS[g.kind]}, {g.state}</div></td>
                    <td className={cx(CELL, "tabular-nums")}><span className="mr-2 text-xs text-ink-500 md:hidden">People</span>{g.places}</td>
                    <td className={cx(CELL, "break-words")}><span className="mr-2 text-xs text-ink-500 md:hidden">Assignee</span>{g.assignee ?? "Nobody yet"}</td>
                    <td className={cx(CELL, "break-words")}><span className="mr-2 text-xs text-ink-500 md:hidden">Our location</span>{g.location}</td>
                    <td className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">Target</span>{showDay(g.targetOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {good.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown.</p>}
          </Card>
          <ActionForm action={bringInMandates}><input type="hidden" name="id" value={id} /><input type="hidden" name="digest" value={digest} /><Submit pending="Saving…">Bring in {mandates(good.length)}</Submit></ActionForm>
        </>
      )}
    </div>
  );
}

function Done({ b }: { b: Import }) {
  if (b.status === "UNDONE") return <Empty title="This import was undone" body={b.kept?.length ? `Its mandates are gone, except those with people in them: ${b.kept.join(", ")}.` : "Its mandates are gone."} action={<Link href={HERE} className="btn-outline">Upload another file</Link>} />;
  return (
    <div className="space-y-6">
      <Card title={`${mandates(b.made ?? 0)} imported`}><p className="text-sm text-ink-700">They are open. <Link href="/console/mandates" className="font-semibold text-brand-700 hover:underline">See them all</Link></p></Card>
      {!!b.skipped?.length && <LeftOut rows={b.skipped} />}
      <ActionButton action={undoMandateImport.bind(null, b.id)} className="btn-outline" confirm="Take these mandates out again? Those that already have people stay.">Undo this import</ActionButton>
    </div>
  );
}
