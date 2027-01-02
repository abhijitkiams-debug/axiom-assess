import Link from "next/link";
import { notFound } from "next/navigation";
import { COLUMNS, deviceView, listFiles, previewFile, type Left } from "@/lib/attendance/device";
import type { Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { requireMover } from "@/lib/people/guard";
import { isSensitive } from "@/lib/people/import-read";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import FromTop from "@/components/FromTop";
import { Badge, Card, cx, Empty, Field, fmtDate, PageHeader } from "@/components/ui";
import { cancelMarks, confirmMarks, matchMarks, uploadMarks } from "../../attendance-actions";

export const dynamic = "force-dynamic";

const HERE = "/console/attendance/files";
const STEP: Record<string, string> = { MATCH: "Match the columns", PREVIEW: "Look it over", DONE: "Brought in" };
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const SHOWN = 100;
const count = (n: number, one: string, more: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;
type View = NonNullable<Awaited<ReturnType<typeof deviceView>>>;

/** Marks from an attendance device's file (FR-C5): upload, match, look it over, confirm. */
export default async function DeviceFiles({ searchParams: s }: { searchParams: { id?: string } }) {
  const { viewer } = await requireMover("TIME");
  if (!s.id) return <Start />;
  const b = await deviceView(s.id);
  if (!b || !(b.status in STEP)) notFound();
  return (
    <>
      <FromTop step={b.status} />
      <PageHeader title={STEP[b.status]} subtitle={<span className="break-words">{b.name}</span>}
        actions={<><Link href={HERE} className="btn-ghost">Files from a device</Link>{b.status !== "DONE" && <ActionButton action={cancelMarks.bind(null, b.id)} className="btn-outline" confirm="Cancel this file? It is deleted and nothing changes.">Cancel</ActionButton>}</>} />
      {b.status === "MATCH" ? <Match b={b} /> : b.status === "PREVIEW" ? <Preview id={b.id} viewer={viewer} /> : <Done b={b} />}
    </>
  );
}

async function Start() {
  const past = await listFiles();
  return (
    <>
      <PageHeader title="Files from a device" subtitle="Bring in what a fingerprint, card or face device recorded. The same file twice adds nothing." actions={<Link href="/console/attendance" className="btn-ghost">Attendance</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Upload a file">
          <ActionForm action={uploadMarks} className="space-y-5">
            <Field label="Excel or CSV file" hint="As the device saves it: a row for each mark, or for each person and day. Up to 5 MB and 60,000 rows.">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            </Field>
            <Submit pending="Reading the file…">Upload</Submit>
          </ActionForm>
        </Card>
        <Card title="Good to know">
          <ul className="space-y-3 text-sm text-ink-700">
            <li>The number in the device has to be the employee number here.</li>
            <li>Only people whose rule says they mark on a device are brought in. Add that rule first; it may start up to 31 days back.</li>
            <li>You see everything before it is saved. Afterwards marks stay; a wrong day is settled or corrected.</li>
            <li>The file is kept encrypted, and deleted once you confirm or cancel, or after 7 days.</li>
          </ul>
        </Card>
      </div>
      {past.length > 0 && (
        <Card title="Files" className="mt-6" pad={false}>
          <ul className="divide-y divide-ink-100">
            {past.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <Link href={`${HERE}?id=${b.id}`} className="min-w-0 break-words font-semibold hover:underline">{b.state.name}</Link>
                <span className="flex flex-wrap items-center gap-3 text-xs text-ink-500">{b.state.add !== undefined && count(b.state.add, "mark", "marks")}<span>{fmtDate(b.createdAt)}</span><Badge tone={b.status === "DONE" ? "green" : "amber"}>{b.status === "DONE" ? "Brought in" : "Not finished"}</Badge></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Match({ b }: { b: View }) {
  return (
    <ActionForm action={matchMarks}>
      <input type="hidden" name="id" value={b.id} />
      <Card title={count(b.rows, "row", "rows")} pad={false}>
        <table className="table block md:table">
          <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">In the file</th><th scope="col">For example</th><th scope="col">Is the</th></tr></thead>
          <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
            {b.headings.map((h, i) => (h || b.samples[i].length > 0) && (
              <tr key={i} className={ROW}>
                <td className={cx(CELL, "break-words font-semibold")}>{h || `Column ${i + 1}`}</td>
                <td className={cx(CELL, "break-words text-ink-500")}>{isSensitive(h) ? "Not shown: pay, bank or ID details" : b.samples[i].join(", ") || "Empty"}</td>
                <td className={cx(CELL, "md:w-64")}>
                  {isSensitive(h) ? <span className="text-ink-500">Always skipped</span> : (
                    <select name={`column ${i}`} defaultValue={b.columns[i]} aria-label={`${h || `Column ${i + 1}`} is the`} className="input">
                      <option value="">Skip this column</option>{Object.entries(COLUMNS).map(([k, x]) => <option key={k} value={k}>{x}</option>)}
                    </select>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="mt-6"><div className="max-w-md"><Field label="If a date could be read two ways, such as 03/04/2027, it is"><select name="order" className="input"><option value="dmy">3 April: the day first</option><option value="mdy">4 March: the month first</option></select></Field></div></Card>
      <div className="mt-6"><Submit pending="Working it out…">Continue</Submit></div>
    </ActionForm>
  );
}

const LeftOut = ({ rows }: { rows: Left[] }) => (
  <Card title={`${count(rows.reduce((n, r) => n + r.rows, 0), "mark is", "marks are")} left out`} pad={false}>
    <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Marks left out">{rows.map((r) => <li key={`${r.number} ${r.why}`} className="break-words px-5 py-3 text-sm"><span className="font-semibold">{[r.number || "No number", r.name].filter(Boolean).join(", ")}</span>, {count(r.rows, "mark", "marks")}: {r.why}</li>)}</ul>
  </Card>
);

async function Preview({ id, viewer }: { id: string; viewer: Viewer }) {
  const p = await previewFile(viewer, id);
  return (
    <div className="space-y-6">
      {p.left.length > 0 && <LeftOut rows={p.left} />}
      {p.add === 0 ? <Empty title="Nothing new to bring in" body={p.known ? `All ${count(p.known, "mark", "marks")} of these people are here already.` : "Every mark has a problem. Check the employee numbers and who marks on a device, then start again."} /> : (
        <>
          <Card title={`${count(p.add, "mark", "marks")} of ${count(p.people.length, "person", "people")}, ${showDay(p.from!)} to ${showDay(p.to!)}`} pad={false}>
            {(p.known > 0 || p.unsaid > 0) && <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-500">{[p.known > 0 && `${count(p.known, "mark is", "marks are")} here already and won’t be added again.`, p.unsaid > 0 && `For ${count(p.unsaid, "mark", "marks")} the file doesn’t say In or Out. The first and the last of a day count.`].filter(Boolean).join(" ")}</p>}
            <ul className="divide-y divide-ink-100">{p.people.slice(0, SHOWN).map((x) => <li key={x.id} className="flex justify-between gap-3 px-5 py-2.5 text-sm"><span className="min-w-0 break-words"><span className="font-semibold">{x.name}</span> <span className="text-ink-500">{x.number}</span></span><span className="tabular-nums">{x.marks}</span></li>)}</ul>
            {p.people.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown.</p>}
          </Card>
          <ActionForm action={confirmMarks}><input type="hidden" name="id" value={id} /><input type="hidden" name="digest" value={p.digest} /><Submit pending="Saving…">Bring in {count(p.add, "mark", "marks")}</Submit></ActionForm>
        </>
      )}
    </div>
  );
}

function Done({ b }: { b: View }) {
  return (
    <div className="space-y-6">
      <Card><p className="text-sm">{count(b.add ?? 0, "mark", "marks")} of {count(b.people ?? 0, "person", "people")}{b.from && b.to && `, ${showDay(b.from)} to ${showDay(b.to)}`}.{!!b.known && ` ${count(b.known, "was", "were")} here already.`}</p><p className="mt-3"><Link href="/console/attendance?tab=settle" className="text-sm font-semibold text-brand-700 hover:underline">See what is still to settle</Link></p></Card>
      {!!b.left?.length && <LeftOut rows={b.left} />}
    </div>
  );
}
