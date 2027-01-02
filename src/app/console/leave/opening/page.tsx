import Link from "next/link";
import { notFound } from "next/navigation";
import { listOpenings, openingView, previewOpening } from "@/lib/leave/opening";
import { showDays } from "@/lib/leave/show";
import type { Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { isSensitive } from "@/lib/people/import-read";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import FromTop from "@/components/FromTop";
import { Badge, Card, cx, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { cancelBalances, confirmBalances, matchBalances, undoBalances, uploadBalances } from "../../leave-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/leave/opening";
const STEP: Record<string, string> = { MATCH: "Match the columns", PREVIEW: "Look it over", DONE: "Check sheet", UNDONE: "Undone" };
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const SHOWN = 100;
const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;
type View = NonNullable<Awaited<ReturnType<typeof openingView>>>;

/** What people had left in the system they come from (FR-A15): upload, match, look it over, confirm, compare, undo. */
export default async function OpeningBalances({ searchParams: s }: { searchParams: { id?: string } }) {
  const { viewer } = await requireMover("TIME");
  if (!s.id) return <Start />;
  const b = await openingView(s.id);
  if (!b || !(b.status in STEP)) notFound();
  const open = b.status === "MATCH" || b.status === "PREVIEW";
  return (
    <>
      <FromTop step={b.status} />
      <PageHeader title={STEP[b.status]} subtitle={<span className="break-words">{b.name}{b.on && `, balances of ${showDay(b.on)}`}</span>}
        actions={<><Link href={HERE} className="btn-ghost">Opening balances</Link>{open && <ActionButton action={cancelBalances.bind(null, b.id)} className="btn-outline" confirm="Cancel this import? The uploaded file is deleted and nothing changes.">Cancel import</ActionButton>}</>} />
      {b.status === "MATCH" ? <Match b={b} today={viewer.today} /> : b.status === "PREVIEW" ? <Preview id={b.id} viewer={viewer} /> : <Sheet b={b} />}
    </>
  );
}

async function Start() {
  const past = await listOpenings();
  return (
    <>
      <PageHeader title="Opening balances" subtitle="Bring over what people had left on one day. You see everything before it is saved, and you can undo it until someone uses the days." actions={<Link href="/console/leave" className="btn-ghost">Leave</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Upload a file">
          <ActionForm action={uploadBalances} className="space-y-5">
            <Field label="Excel or CSV file" hint="One row for each person, with their employee number, and a column for each kind of leave. Up to 5 MB.">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            </Field>
            <Submit pending="Reading the file…">Upload</Submit>
          </ActionForm>
        </Card>
        <Card title="Good to know">
          <ul className="space-y-3 text-sm text-ink-700">
            <li>Import your people first, and switch on their leave policy with a first day on or before the date of the balances.</li>
            <li>The number in the file becomes the balance on that day. Leave earned later is added to it.</li>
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

function Match({ b, today }: { b: View; today: string }) {
  if (!b.types.length) return <Empty title="No kinds of leave yet" body="Add a leave policy first, so there is something to match the columns to." action={<Link href="/console/leave/setup" className="btn-outline">Policies and holidays</Link>} />;
  return (
    <ActionForm action={matchBalances}>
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
                      <option value="">Skip this column</option><option value="number">Employee number</option>{b.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="mt-6"><Field label="These are the balances at the end of"><input type="date" name="on" max={today} defaultValue={today} className="input max-w-xs" required /></Field></Card>
      <div className="mt-6"><Submit pending="Working it out…">Continue</Submit></div>
    </ActionForm>
  );
}

const LeftOut = ({ rows }: { rows: { row: number; number: string; why: string }[] }) => (
  <Card title={`${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "row is" : "rows are"} left out`} pad={false}>
    <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Rows left out">{rows.map((r) => <li key={r.row} className="break-words px-5 py-3 text-sm"><span className="font-semibold">Row {r.row}{r.number && `, ${r.number}`}</span>: {r.why}</li>)}</ul>
  </Card>
);

async function Preview({ id, viewer }: { id: string; viewer: Viewer }) {
  const p = await previewOpening(viewer, id);
  const good = p.lines.filter((l) => !l.why), bad = p.lines.flatMap((l) => (l.why ? [{ row: l.row, number: l.number, why: l.why }] : []));
  return (
    <div className="space-y-6">
      {bad.length > 0 && <LeftOut rows={bad} />}
      {good.length === 0 ? <Empty title="Nothing to bring in" body="Every row has a problem. Correct the file, or the people and their policy, then start again." /> : (
        <>
          <Card title={people(good.length)} pad={false}>
            <div className="md:overflow-x-auto">
              <table className="table block md:table">
                <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th>{p.totals.map((t) => <th key={t.typeId} scope="col">{t.name}</th>)}</tr></thead>
                <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                  {good.slice(0, SHOWN).map((l) => (
                    <tr key={l.row} className={ROW}>
                      <td className={CELL}><span className="break-words font-semibold">{l.name}</span><div className="text-xs text-ink-500">{l.number}</div></td>
                      {p.totals.map((t) => {
                        const c = l.cells.find((x) => x.typeId === t.typeId);
                        return <td key={t.typeId} className={cx(CELL, "tabular-nums", !c && "max-md:!hidden")}><span className="mr-2 text-xs text-ink-500 md:hidden">{t.name}</span>{c ? <>{showDays(c.file)}{c.was !== c.file && <span className="text-ink-500"> (now {showDays(c.was)})</span>}</> : "—"}</td>;
                      })}
                    </tr>
                  ))}
                  <tr className={ROW}><td className={cx(CELL, "font-semibold")}>Everyone together</td>{p.totals.map((t) => <td key={t.typeId} className={cx(CELL, "font-semibold tabular-nums")}><span className="mr-2 text-xs text-ink-500 md:hidden">{t.name}</span>{showDays(t.file)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            {good.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown. The last line adds up everyone.</p>}
          </Card>
          <ActionForm action={confirmBalances}><input type="hidden" name="id" value={id} /><input type="hidden" name="digest" value={p.digest} /><Submit pending="Saving…">Set these balances on {showDay(p.on)}</Submit></ActionForm>
        </>
      )}
    </div>
  );
}

function Sheet({ b }: { b: View }) {
  if (b.status === "UNDONE") return <Empty title="This import was undone" body="The balances are as they were before it." action={<Link href={HERE} className="btn-outline">Upload another file</Link>} />;
  return (
    <div className="space-y-6">
      <Card title={`${people(b.people ?? 0)} imported. Compare with your old system.`} pad={false}>
        <table className="table">
          <thead><tr><th scope="col">Kind of leave</th><th scope="col">In the file</th><th scope="col">Here</th></tr></thead>
          <tbody>{b.totals?.map((t) => <tr key={t.typeId}><td className="break-words font-semibold">{t.name}</td><td className="tabular-nums">{showDays(t.file)}</td><td className="tabular-nums">{showDays(t.here)}</td></tr>)}</tbody>
        </table>
      </Card>
      {!!b.skipped?.length && <LeftOut rows={b.skipped} />}
      <ActionButton action={undoBalances.bind(null, b.id)} className="btn-outline" confirm="Take these balances out again? This works until someone uses the days.">Undo this import</ActionButton>
    </div>
  );
}
