import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import { requireMover } from "@/lib/people/guard";
import { ALWAYS, FIELD_LABEL, isKind, STATUS_LABEL, TYPE_LABEL } from "@/lib/people/fields";
import { listImports, loadImport, matchView, previewImport, wordsView, type ImportStatus } from "@/lib/people/import";
import { KEY_LABEL, TARGETS, wordKey } from "@/lib/people/import-read";
import type { Line, Word } from "@/lib/people/import-plan";
import type { Viewer } from "@/lib/people/access";
import CreateMissing from "@/components/CreateMissing";
import FromTop from "@/components/FromTop";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, cx, Field, fmtDate, PageHeader, Stat } from "@/components/ui";
import { cancelPeople, checkPeople, confirmPeople, matchPeople, matchWords, undoPeople, uploadPeople } from "../../import-actions";

export const dynamic = "force-dynamic";

type Import = NonNullable<Awaited<ReturnType<typeof loadImport>>>;
type Query = { id?: string; step?: string; at?: string };
const HERE = "/console/employees/import";
const STEP: Record<ImportStatus, string> = { MATCH: "Match the columns", WORDS: "Match the words", PREVIEW: "Look it over", DONE: "Check sheet", UNDONE: "Undone" };
const TONE = { MATCH: "amber", WORDS: "amber", PREVIEW: "amber", DONE: "green", UNDONE: "gray" } as const satisfies Record<ImportStatus, string>;
/** A table cell; on a phone, one line of the row's block. */
const CELL = "max-md:block max-md:!border-0 max-md:!py-1";
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;
const rows = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "row" : "rows"}`;

export default async function MoveIn({ searchParams: s }: { searchParams: Query }) {
  const { viewer } = await requireMover("EMPLOYEES");
  if (!s.id) return <Start />;
  const b = await loadImport(s.id);
  if (!b || !(b.status in STEP)) notFound();
  const words = b.status === "WORDS" || (b.status === "PREVIEW" && s.step === "words");
  const open = b.status !== "DONE" && b.status !== "UNDONE";
  return (
    <>
      <FromTop step={words ? "WORDS" : b.status} />
      <PageHeader
        title={words ? STEP.WORDS : STEP[b.status]}
        subtitle={<span className="break-words">{b.state.name}{b.state.kind === "HISTORY" && ", past job changes"}</span>}
        actions={<><Link href={HERE} className="btn-ghost">All imports</Link>{open && <ActionButton action={cancelPeople.bind(null, b.id)} className="btn-outline" confirm="Cancel this import? The uploaded file is deleted and nothing changes.">Cancel import</ActionButton>}</>}
      />
      {b.status === "MATCH" ? <Match id={b.id} at={s.at} /> : words ? <Words b={b} /> : b.status === "PREVIEW" ? <Preview b={b} viewer={viewer} /> : <Sheet b={b} />}
    </>
  );
}

/* ------------------------------ Upload ------------------------------ */

async function Start() {
  const past = await listImports();
  return (
    <>
      <PageHeader title="Import people"subtitle="Bring your people over from a spreadsheet or another HR system. You see everything before it is saved, and you can undo it." actions={<Link href="/console/employees" className="btn-ghost">Employees</Link>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card title="Upload a file">
          <ActionForm action={uploadPeople} className="space-y-5">
            <fieldset>
              <legend className="label">What is in it?</legend>
              <div className="space-y-2 text-sm">
                <label className="flex items-start gap-2"><input type="radio" name="kind" value="PEOPLE" defaultChecked className="mt-0.5" /><span>People<span className="block text-xs text-ink-500">One row for each person. Leavers can be in it too.</span></span></label>
                <label className="flex items-start gap-2"><input type="radio" name="kind" value="HISTORY" className="mt-0.5" /><span>Past job changes<span className="block text-xs text-ink-500">One row for each change, with its date. Import the people first.</span></span></label>
              </div>
            </fieldset>
            <Field label="Excel or CSV file" hint="Up to 5 MB and 5,000 rows. Use the file as your old system gives it to you.">
              <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            </Field>
            <Submit pending="Reading the file…">Upload</Submit>
          </ActionForm>
        </Card>
        <Card title="Good to know">
          <ul className="space-y-3 text-sm text-ink-700">
            <li>No file yet? <a href="/api/templates/employees.xlsx" className="font-semibold text-brand-600 hover:underline">Download our template</a>.</li>
            <li>Nobody gets a sign-in or an email from this.</li>
            <li>Salary, bank and ID numbers are skipped and never stored.</li>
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
                <span className="flex items-center gap-3 text-xs text-ink-500">{fmtDate(b.createdAt)}<Badge tone={TONE[b.status]}>{b.status === "DONE" ? (b.state.checked ? "Checked" : "Imported") : b.status === "UNDONE" ? "Undone" : "Not finished"}</Badge></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

/* ------------------------------ Columns ------------------------------ */

async function Match({ id, at }: { id: string; at?: string }) {
  const [sheet, row] = (at ?? "").split(" ").map(Number);
  const [m, items] = await Promise.all([
    matchView(id, at ? { sheet, row } : undefined),
    prisma.orgItem.findMany({ where: { retiredOn: null, kind: { in: ["LEGAL_ENTITY", "LOCATION"] } }, orderBy: { name: "asc" }, select: { kind: true, name: true } }),
  ]);
  const lacking = m.kind === "PEOPLE" ? ALWAYS.filter((f) => !m.columns.includes(f)) : [];
  return (
    <div className="space-y-6">
      <form className="card flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="id" value={id} />
        <div className="min-w-0 flex-1 basis-64">
          <Field label="The headings are in">
            <select key={`${m.sheet} ${m.row}`} name="at" defaultValue={`${m.sheet} ${m.row}`} className="input">
              {m.sheets.flatMap((x, i) => x.first.map((r) => <option key={`${i} ${r.row}`} value={`${i} ${r.row}`}>{m.sheets.length > 1 && `${x.name}, `}Row {r.row}:{r.text}</option>))}
            </select>
          </Field>
        </div>
        <button className="btn-outline">Use this row</button>
      </form>
      <ActionForm key={`${m.sheet} ${m.row}`} action={matchPeople}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="sheet" value={m.sheet} />
        <input type="hidden" name="row" value={m.row} />
        <Card title={`${m.columns.filter(Boolean).length} of ${m.headings.filter(Boolean).length} columns matched, ${rows(m.rows)}`} pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">In the file</th><th scope="col">For example</th><th scope="col">Goes to</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {m.headings.map((h, i) => (h || m.samples[i].length > 0) && (
                <tr key={i} className={ROW}>
                  <td className={cx(CELL, "break-words font-semibold")}>{h || `Column ${i + 1}`}</td>
                  <td className={cx(CELL, "break-words text-ink-500")}>{m.sensitive[i] ? "Not shown: pay, bank or ID details" : m.samples[i].join(", ") || "Empty"}</td>
                  <td className={cx(CELL, "md:w-64")}>
                    {m.sensitive[i] ? <span className="text-ink-500">Always skipped</span> : (
                      <select name={`column ${i}`} defaultValue={m.columns[i] ?? ""} aria-label={`${h || `Column ${i + 1}`} goes to`} className="input">
                        <option value="">Skip this column</option>
                        {TARGETS[m.kind].map((t) => <option key={t} value={t}>{KEY_LABEL[t]}</option>)}
                      </select>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="mt-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Dates like 03/04/2026 mean" hint={m.order === null ? "The dates in this file could be read both ways, so please say." : undefined}>
              <select name="order" defaultValue={m.order === "dmy" || m.order === "mdy" ? m.order : ""} className="input">
                <option value="">{m.order === null ? "Choose" : "There are none in this file"}</option>
                <option value="dmy">3 April, the day comes first</option>
                <option value="mdy">4 March, the month comes first</option>
              </select>
            </Field>
            {lacking.map((f) => (
              <Field key={f} label={`${FIELD_LABEL[f]} for everyone`} hint="Used if no column is matched to it.">
                <select name={`same ${f}`} defaultValue="" className="input">
                  <option value="">Choose</option>
                  {(f === "EMPLOYMENT_TYPE" ? Object.values(TYPE_LABEL) : items.filter((i) => i.kind === f).map((i) => i.name)).map((n) => <option key={n}>{n}</option>)}
                </select>
              </Field>
            ))}
          </div>
          <p className="mt-4 text-sm text-ink-500">Skipped columns are deleted from the stored file when you continue. We remember your matches for next time.</p>
          <div className="mt-4"><Submit pending="Matching…">Continue</Submit></div>
        </Card>
      </ActionForm>
    </div>
  );
}

/* ------------------------------ Words ------------------------------ */

async function Words({ b }: { b: Import }) {
  const [words, items] = await Promise.all([wordsView(b.id), prisma.orgItem.findMany({ orderBy: { name: "asc" }, select: { id: true, kind: true, name: true, retiredOn: true } })]);
  const options = (w: Word): [string, string][] =>
    w.field === "EMPLOYMENT_TYPE" ? Object.entries(TYPE_LABEL)
      : w.field === "status" ? Object.entries(STATUS_LABEL)
      : [["new", `Create “${w.word}”`], ...items.filter((i) => i.kind === w.field && (!i.retiredOn || i.id === w.value)).map((i): [string, string] => [i.id, i.name])];
  const list = (some: Word[]) => (
    <ul className="divide-y divide-ink-100">
      {some.map((w) => {
        const label = w.field === "status" ? "Status" : FIELD_LABEL[w.field];
        const key = `${w.field} ${wordKey(w.word)}`;
        return (
          <li key={key} className="grid gap-2 px-5 py-3 text-sm sm:grid-cols-[1fr_16rem] sm:items-center">
            <span className="min-w-0 break-words"><span className="font-semibold">{w.word}</span><span className="block text-xs text-ink-500">{label}, {rows(w.count)}</span></span>
            <select name={`word ${key}`} defaultValue={w.value ?? ""} aria-label={`${label} ${w.word} means`} className="input">
              <option value="">Skip these rows</option>
              {options(w).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </li>
        );
      })}
    </ul>
  );
  const [open, known] = [words.filter((w) => !w.value), words.filter((w) => w.value)];
  return (
    <ActionForm action={matchWords}>
      <input type="hidden" name="id" value={b.id} />
      {open.length > 0
        ? <Card title={`${open.length} we don’t know`} pad={false} action={open.some((w) => isKind(w.field)) && <CreateMissing />}>{list(open)}</Card>
        : <p className="text-sm text-ink-700">We know every word in this file. Look them over, or go on.</p>}
      {known.length > 0 && <Fold title={`${known.length} we recognised`}>{list(known)}</Fold>}
      <div className="mt-6"><Submit pending="Working it out…">Continue</Submit></div>
    </ActionForm>
  );
}

/* ------------------------------ Preview ------------------------------ */

async function Preview({ b, viewer }: { b: Import; viewer: Viewer }) {
  const p = await previewImport(viewer, b.id);
  const of = (s: Line["state"]) => p.lines.filter((l) => l.state === s);
  const [bad, changed, added, same] = [of("problem"), of("changed"), of("new"), of("same")];
  const history = b.state.kind === "HISTORY";
  const asked = (l: Line) => l.changes.some((c) => c.ask);
  const [asks, plain] = [changed.filter(asked), changed.filter((l) => !asked(l))];
  const notes = p.lines.filter((l) => l.notes.length && l.state !== "problem");
  const none = bad.length === p.lines.length;
  return (
    <ActionForm action={confirmPeople}>
      <div key={p.digest}>{/* a new preview starts without ticks; the form around it keeps its message */}
      <input type="hidden" name="id" value={b.id} />
      <input type="hidden" name="digest" value={p.digest} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="New" value={added.length} tone="mint" hint={history ? "Past changes to add" : "People to add"} />
        <Stat label="Changed" value={changed.length} hint="People here already" />
        <Stat label="Same" value={same.length} tone="ink" hint="Nothing to do" />
        <Stat label="Problems" value={bad.length} tone={bad.length ? "rose" : "ink"} hint="Skipped if you go on" />
      </div>

      {bad.length > 0 && (
        <Card title={`${rows(bad.length)} with a problem`} className="mt-6" pad={false} action={<Link href={`${HERE}?id=${b.id}&step=words`} className="btn-outline btn-sm">Change word matches</Link>}>
          <Lines lines={bad}>{(l) => <span className="text-ink-700">{l.why.join(" ")}</span>}</Lines>
          <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">Fix them in the file and upload it again, now or later. Everyone already imported is recognised by their number.</p>
        </Card>
      )}
      {asks.length > 0 && (
        <Card title={`${people(asks.length)} changed in both places`} className="mt-6" pad={false}>
          <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-700">What is here stays, unless you tick the file’s value.</p>
          <Lines lines={asks} all>{(l) => (
            <span className="block space-y-1.5">
              {l.changes.map((c) => c.ask
                ? <label key={c.id} className="flex items-start gap-2"><input type="checkbox" name="take" value={c.id} className="mt-0.5" /><span>{c.label}: use {c.to ?? "nothing"}{c.from ? `, not ${c.from}` : ""}</span></label>
                : <span key={c.id} className="block">{change(c)}</span>)}
            </span>
          )}</Lines>
        </Card>
      )}
      {plain.length > 0 && <Fold title={`${people(plain.length)} changed`} open={plain.length <= 20}><Lines lines={plain}>{(l) => <span>{l.changes.map(change).join(". ")}</span>}</Lines></Fold>}
      {notes.length > 0 && <Fold title={`${rows(notes.length)} to look at`} open><Lines lines={notes}>{(l) => <span>{l.notes.join(" ")}</span>}</Lines></Fold>}
      {p.creates.length > 0 && (
        <Fold title={`${p.creates.length} new in your structure`}>
          <ul className="divide-y divide-ink-100">{p.creates.map((c) => <Pair key={`${c.kind} ${c.name}`} name={c.name} value={FIELD_LABEL[c.kind]} />)}</ul>
        </Fold>
      )}
      {added.length > 0 && <Fold title={`${history ? rows(added.length) : people(added.length)} to add`}><Lines lines={added} /></Fold>}
      {p.missing.length > 0 && (
        <Fold title={`${people(p.missing.length)} here, but not in the file`}>
          <p className="border-b border-ink-100 px-5 py-3 text-sm text-ink-700">They stay as they are. If someone has left, record it on their page.</p>
          <ul className="divide-y divide-ink-100">{p.missing.slice(0, SHOWN).map((m) => <Pair key={m.number} name={m.name} hint={m.number} value={STATUS_LABEL[m.status]} />)}</ul>
          <More n={p.missing.length} />
        </Fold>
      )}
      {p.skipped.length > 0 && <p className="mt-6 break-words text-sm text-ink-500">Columns skipped: {p.skipped.join(", ")}.</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Submit pending="Saving everything…" disabled={none}>{added.length + changed.length || none ? `Import ${rows(added.length + changed.length)}` : "Finish"}</Submit>
        <span className="text-sm text-ink-500">{none ? "Every row has a problem, so there is nothing to import." : "All of it is saved, or none. You can undo it until someone changes one of these records."}</span>
      </div>
      </div>
    </ActionForm>
  );
}
const change = (c: Line["changes"][number]) => (c.from ? `${c.label}: ${c.from} to ${c.to ?? "none"}` : c.to ? `${c.label}: ${c.to}` : `${c.label} removed`);

const SHOWN = 200;
const More = ({ n }: { n: number }) => (n > SHOWN ? <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">The first {SHOWN} of {n.toLocaleString("en-IN")}.</p> : null);
const Pair = ({ name, hint, value }: { name: string; hint?: string; value: string }) => (
  <li className="flex justify-between gap-3 px-5 py-2.5 text-sm"><span className="min-w-0 break-words"><span className="font-semibold">{name}</span>{hint && <span className="text-ink-500"> {hint}</span>}</span><span className="shrink-0 text-ink-500">{value}</span></li>
);
function Lines({ lines, all, children }: { lines: Line[]; all?: boolean; children?: (l: Line) => ReactNode }) {
  return (
    <>
      <ul className="divide-y divide-ink-100">
        {(all ? lines : lines.slice(0, SHOWN)).map((l) => (
          <li key={`${l.source} ${l.row}`} className={cx("grid gap-1 px-5 py-2.5 text-sm", children && "sm:grid-cols-[14rem_1fr] sm:gap-4")}>
            <span className="min-w-0 break-words"><span className="font-semibold">{l.name || "No name"}</span><span className="block text-xs text-ink-500">Row {l.row}{l.number && `, ${l.number}`}</span></span>
            {children && <span className="min-w-0 break-words">{children(l)}</span>}
          </li>
        ))}
      </ul>
      {!all && <More n={lines.length} />}
    </>
  );
}
function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="card mt-6" open={open}>
      <summary className="cursor-pointer rounded-2xl px-5 py-4 text-sm font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">{title}</summary>
      <div className="border-t border-ink-100">{children}</div>
    </details>
  );
}

/* ------------------------------ Check sheet ------------------------------ */

async function Sheet({ b }: { b: Import }) {
  const { result: r, checked, doneAt } = b.state;
  if (b.status === "UNDONE" || !r) return <p className="text-sm text-ink-700">This import was undone. The records are as they were before it.</p>;
  const by = checked && (await prisma.user.findUnique({ where: { id: checked.by }, select: { name: true } }));
  const { created, changed, same, skipped } = r.counts;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Added" value={created} tone="mint" /><Stat label="Changed" value={changed} /><Stat label="Same" value={same} tone="ink" /><Stat label="Skipped" value={skipped} tone={skipped ? "rose" : "ink"} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {checked
          ? <p className="text-sm text-emerald-800">Checked by {by?.name ?? "someone no longer here"}, {fmtDate(checked.at)}.</p>
          : <ActionButton action={checkPeople.bind(null, b.id)} className="btn-primary">Mark as checked</ActionButton>}
        <ActionButton action={undoPeople.bind(null, b.id)} className="btn-outline" confirm="Undo this import? The people it added are removed, and what it changed goes back to what it was.">Undo import</ActionButton>
        <Link href="/console/employees" className="btn-ghost">See your people</Link>
      </div>
      {r.totals.length > 0 && (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
          {r.totals.map((t) => (
            <Card key={t.name} title={t.name} pad={false}>
              <table className="table">
                <thead><tr><th scope="col">{t.name}</th><th scope="col" className="text-right">In the file</th><th scope="col" className="text-right">Here</th></tr></thead>
                <tbody>
                  {t.rows.map(([label, file, here]) => (
                    <tr key={label}><td className="break-words">{label}</td><td className="text-right tabular-nums">{file}</td><td className={cx("text-right tabular-nums", file !== here && "font-semibold text-amber-700")}>{here}{file !== here && <span className="sr-only">, not the same</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </div>
      )}
      {r.rows.length > 0 && (
        <Card title={r.totals.length ? "Why they differ" : "Skipped"} className="mt-6" pad={false}>
          <ul className="divide-y divide-ink-100">
            {r.rows.slice(0, 500).map((x, i) => (
              <li key={i} className="grid gap-1 px-5 py-2.5 text-sm sm:grid-cols-[14rem_1fr] sm:gap-4">
                <span className="min-w-0 break-words"><span className="font-semibold">{x.name || "No name"}</span><span className="block text-xs text-ink-500">{[x.row && `Row ${x.row}`, x.number].filter(Boolean).join(", ")}</span></span>
                <span className="min-w-0 break-words text-ink-700">{x.why}</span>
              </li>
            ))}
          </ul>
          {r.rows.length > 500 && <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">The first 500 of {r.rows.length.toLocaleString("en-IN")}.</p>}
        </Card>
      )}
      <p className="mt-6 text-xs text-ink-500">Imported {fmtDate(doneAt)}. The totals are as they were then.</p>
    </>
  );
}
