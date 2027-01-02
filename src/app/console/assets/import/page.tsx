import Link from "next/link";
import { notFound } from "next/navigation";
import { assetImport, listAssetImports, previewAssets } from "@/lib/desks/asset-import";
import type { Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { isSensitive } from "@/lib/people/import-read";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import FromTop from "@/components/FromTop";
import { Badge, Card, cx, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { bringInAssets, cancelAssetImport, matchAssetColumns, undoAssetImport, uploadAssets } from "../../asset-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import assets" };

const HERE = "/console/assets/import";
const STEP: Record<string, string> = { MATCH: "Match the columns", PREVIEW: "Look it over", DONE: "Imported", UNDONE: "Undone" };
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const SHOWN = 100;
const items = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "item" : "items"}`;
type Import = NonNullable<Awaited<ReturnType<typeof assetImport>>>;

/** Items from a file (FR-B4): upload, match, look it over, confirm, undo. */
export default async function ImportAssets({ searchParams: s }: { searchParams: { id?: string } }) {
  const { viewer } = await requireMover("ASSETS");
  if (!s.id) return <Start />;
  const b = await assetImport(s.id);
  if (!b || !(b.status in STEP)) notFound();
  const open = b.status === "MATCH" || b.status === "PREVIEW";
  return (
    <>
      <FromTop step={b.status} />
      <PageHeader title={STEP[b.status]} subtitle={<span className="break-words">{b.name}</span>}
        actions={<><Link href="/console/assets" className="btn-ghost">Assets</Link>{open && <ActionButton action={cancelAssetImport.bind(null, b.id)} className="btn-outline" confirm="Cancel this import? The uploaded file is deleted and nothing changes.">Cancel import</ActionButton>}</>} />
      {b.status === "MATCH" ? <Match b={b} today={viewer.today} /> : b.status === "PREVIEW" ? <Preview id={b.id} viewer={viewer} /> : <Done b={b} />}
    </>
  );
}

async function Start() {
  const past = await listAssetImports();
  return (
    <>
      <PageHeader title="Import assets" subtitle="Bring in the list you have. You see everything before it is saved, and you can undo it until one of the items moves on." actions={<Link href="/console/assets" className="btn-ghost">Assets</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Upload a file">
          <ActionForm action={uploadAssets} className="space-y-5">
            <Field label="Excel or CSV file" hint="One row for each item, with its tag. Up to 5,000 rows and 5 MB.">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            </Field>
            <Submit pending="Reading the file…">Upload</Submit>
          </ActionForm>
        </Card>
        <Card title="Good to know">
          <ul className="space-y-3 text-sm text-ink-700">
            <li>Add your <Link href="/console/desks" className="font-semibold text-brand-700 hover:underline">kinds of item</Link> and their details first, so there is something to match the columns to.</li>
            <li>Say who has an item with their employee number or work email. Each of them is asked to confirm it, so this is a stock check too.</li>
            <li>The file is kept encrypted, and deleted once you confirm or cancel, or after 7 days.</li>
          </ul>
        </Card>
      </div>
      {past.length > 0 && (
        <Card title="Imports" className="mt-6" pad={false}>
          <ul className="divide-y divide-ink-100">
            {past.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <Link href={`${HERE}?id=${b.id}`} className="min-w-0 break-words font-semibold hover:underline">{b.state.name}</Link>
                <span className="flex items-center gap-3 text-xs text-ink-500">{fmtDate(b.createdAt)}<Badge tone={b.status === "DONE" ? "green" : b.status === "UNDONE" ? "gray" : "amber"}>{b.status === "DONE" ? "Imported" : b.status === "UNDONE" ? "Undone" : "Not finished"}</Badge></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Match({ b, today }: { b: Import; today: string }) {
  if (!b.kinds.length) return <Empty title="No kinds of item yet" body="Add one to a desk first, so there is something to match the columns to." action={<Link href="/console/desks" className="btn-outline">Desks</Link>} />;
  return (
    <ActionForm action={matchAssetColumns}>
      <input type="hidden" name="id" value={b.id} />
      <Card title={`${b.rows.toLocaleString("en-IN")} ${b.rows === 1 ? "row" : "rows"}`} pad={false}>
        <table className="table block md:table">
          <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">In the file</th><th scope="col">For example</th><th scope="col">Goes to</th></tr></thead>
          <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
            {b.headings.map((h, i) => (h || b.samples[i].length > 0) && (
              <tr key={i} className={ROW}>
                <td className={cx(CELL, "break-words font-semibold")}>{h || `Column ${i + 1}`}</td>
                <td className={cx(CELL, "break-words text-ink-500")}>{isSensitive(h) ? "Not shown: pay, bank or ID details" : b.samples[i].join(", ") || "Empty"}</td>
                <td className={cx(CELL, "md:w-64")}>
                  {isSensitive(h) ? <span className="text-ink-500">Always skipped</span> : (
                    <select name={`column ${i}`} defaultValue={b.columns[i]} aria-label={`${h || `Column ${i + 1}`} goes to`} className="input">
                      <option value="">Skip this column</option>{b.targets.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="For the whole file" className="mt-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Kind, if no column says it"><select name="kindId" className="input" defaultValue=""><option value="">A column says it</option>{b.kinds.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          <Field label="Dates are written"><select name="order" className="input" defaultValue={b.order}><option value="dmy">Day first: 31/12/2026</option><option value="mdy">Month first: 12/31/2026</option></select></Field>
          <Field label="Since when, if a row doesn’t say"><input type="date" name="on" max={today} defaultValue={today} className="input" required /></Field>
        </div>
      </Card>
      <div className="mt-6"><Submit pending="Working it out…">Continue</Submit></div>
    </ActionForm>
  );
}

const LeftOut = ({ rows }: { rows: { row: number; tag: string; why: string }[] }) => (
  <Card title={`${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "row is" : "rows are"} left out`} pad={false}>
    <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Rows left out">{rows.map((r) => <li key={r.row} className="break-words px-5 py-3 text-sm"><span className="font-semibold">Row {r.row}{r.tag && `, ${r.tag}`}</span>: {r.why}</li>)}</ul>
  </Card>
);

async function Preview({ id, viewer }: { id: string; viewer: Viewer }) {
  const { good, bad, digest } = await previewAssets(viewer, id), given = good.filter((g) => g.holder).length;
  return (
    <div className="space-y-6">
      {bad.length > 0 && <LeftOut rows={bad} />}
      {good.length === 0 ? <Empty title="Nothing to bring in" body="Every row has a problem. Correct the file, or the people and kinds, then start again." /> : (
        <>
          <Card title={`${items(good.length)}, ${given.toLocaleString("en-IN")} with someone`} pad={false}>
            <table className="table block md:table">
              <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Item</th><th scope="col">Who has it</th><th scope="col">Location</th><th scope="col">Since</th></tr></thead>
              <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                {good.slice(0, SHOWN).map((g) => (
                  <tr key={g.row} className={ROW}>
                    <td className={CELL}><span className="break-words font-semibold">{g.tag}</span><div className="break-words text-xs text-ink-500">{g.kind}</div></td>
                    <td className={CELL}>{g.holder ? <><span className="break-words">{g.holder}</span><div className="text-xs text-ink-500">{g.number}</div></> : "In stock"}</td>
                    <td className={cx(CELL, "break-words", !g.location && "max-md:!hidden")}>{g.location ?? "—"}</td>
                    <td className={CELL}>{showDay(g.since)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {good.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown.</p>}
          </Card>
          <ActionForm action={bringInAssets}><input type="hidden" name="id" value={id} /><input type="hidden" name="digest" value={digest} /><Submit pending="Saving…">Bring in {items(good.length)}</Submit></ActionForm>
        </>
      )}
    </div>
  );
}

function Done({ b }: { b: Import }) {
  if (b.status === "UNDONE") return <Empty title="This import was undone" body="Its items are gone." action={<Link href={HERE} className="btn-outline">Upload another file</Link>} />;
  return (
    <div className="space-y-6">
      <Card title={`${items(b.items ?? 0)} imported`}>
        <p className="text-sm text-ink-700">{b.given ? `${b.given === 1 ? "1 is" : `${b.given.toLocaleString("en-IN")} are`} with someone, who is asked to confirm it.` : "All of them are in stock."} <Link href="/console/assets" className="font-semibold text-brand-700 hover:underline">See them all</Link></p>
      </Card>
      {!!b.skipped?.length && <LeftOut rows={b.skipped} />}
      <ActionButton action={undoAssetImport.bind(null, b.id)} className="btn-outline" confirm="Take these items out again? This works until one of them moves on.">Undo this import</ActionButton>
    </div>
  );
}
