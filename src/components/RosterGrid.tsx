"use client";
import { useEffect, useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { fillRoster, publishRoster, saveRoster } from "@/app/my/attendance-actions";
import { Notice } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import { Badge, Card, cx } from "@/components/ui";
import { saysShift } from "@/lib/attendance/day";
import type { Cell, Week } from "@/lib/attendance/rosters";
import { showDay, weekday } from "@/lib/people/fields";

const CELL = "max-md:flex max-md:items-center max-md:gap-3 max-md:!border-0 max-md:!py-1 md:!px-1 md:!align-top"; // a list on a phone, as on the Leave page
const ROW = "block px-1 py-3 md:table-row md:p-0";
/** What a cell is, as the value of its list: nothing, "0" for a day off, or the halves worked and the shift. */
const valueOf = (c: Cell) => (c.state === "none" ? "" : c.work ? `${c.work}:${c.shiftId ?? ""}` : "0");
const toRow = (value: string) => { if (!value) return null; const [work, shiftId] = value.split(":"); return { work: Number(work), shiftId: shiftId || null }; };
type Edit = { employeeId: string; day: string; was: string; value: string };

/** One team's week: fill it, change days, publish it. Drafts are seen by nobody else. */
export default function RosterGrid({ team, week }: { team: string; week: Week }) {
  const [busy, start] = useTransition(), looks = useReadOnly();
  const [state, setState] = useState<ActionResult>();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  // Someone else changed that day after it was edited here: theirs stands, and the cell says so.
  const cells = new Map(week.rows.flatMap((r) => r.days.map((c) => [`${r.id} ${c.day}`, c] as const)));
  const dirty = Object.values(edits).filter((e) => cells.get(`${e.employeeId} ${e.day}`)?.key === e.was), names = new Map(week.shifts.map((s) => [s.id, s.name]));
  const run = (work: () => Promise<ActionResult>, after?: () => void) => start(async () => {
    try {
      const r = await work();
      setState(r);
      if (r?.ok) after?.();
    } catch { setState({ error: "It wasn’t saved. Check your connection and try again." }); }
  });
  const waits = dirty.length > 0;
  useEffect(() => {
    if (!waits) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    // Links inside the site don't unload the page.
    const link = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (a && !a.getAttribute("href")!.startsWith("#") && !e.metaKey && !e.ctrlKey && !e.shiftKey && !window.confirm("Leave without saving your changes?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", ask);
    document.addEventListener("click", link, true);
    return () => { window.removeEventListener("beforeunload", ask); document.removeEventListener("click", link, true); };
  }, [waits]);
  const edit = (employeeId: string, c: Cell, value: string) => setEdits((all) => {
    const { [`${employeeId} ${c.day}`]: _, ...rest } = all;
    return value === valueOf(c) ? rest : { ...rest, [`${employeeId} ${c.day}`]: { employeeId, day: c.day, was: c.key, value } };
  });
  const save = () => {
    // Leave on a day that is needed no longer goes back, and putting the day back doesn't take it again.
    const onLeave = dirty.filter((e) => { const c = cells.get(`${e.employeeId} ${e.day}`)!; return c.leave > 0 && c.state === "published" && (toRow(e.value)?.work ?? 0) < c.work; }).length;
    if (onLeave && !window.confirm(`${onLeave === 1 ? "One of these days is" : `${onLeave} of these days are`} on leave. Taking work off a day gives its leave back, and it isn’t booked again if you change the day back. Save?`)) return;
    run(() => saveRoster(team, week.monday, dirty.map(({ value, ...e }) => ({ ...e, to: toRow(value) }))), () => setEdits({}));
  };
  const said = (c: Cell) => (!c.work ? "Day off" : `${names.get(c.shiftId ?? "") ?? "Working"}${c.work === 1 ? ", half" : ""}`);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {week.empty > 0 && !looks && <button type="button" className="btn-outline" disabled={busy || waits} onClick={() => run(() => fillRoster(team, week.monday))}>Fill {week.empty} empty {week.empty === 1 ? "day" : "days"}</button>}
        {waits && <button type="button" className="btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : `Save ${dirty.length} ${dirty.length === 1 ? "change" : "changes"}`}</button>}
        {waits && <button type="button" className="btn-ghost" disabled={busy} onClick={() => setEdits({})}>Undo them</button>}
        {week.drafts > 0 && !waits && !looks && <button type="button" className="btn-primary" disabled={busy} onClick={() => { if (window.confirm(`Publish ${week.drafts} ${week.drafts === 1 ? "day" : "days"}? Each person sees their own days, and attendance and leave go by them from then on. Leave on a day that is now off goes back to the person.`)) run(() => publishRoster(team, week.monday)); }}>{busy ? "Saving…" : "Publish the week"}</button>}
        <span className="text-sm text-ink-500">{waits ? "Not saved yet." : week.drafts > 0 ? `${week.drafts} ${week.drafts === 1 ? "day is" : "days are"} still a draft.` : week.empty > 0 ? "Filling takes each person’s usual days and shift." : "Nothing waits to be published."}</span>
      </div>
      <Notice state={state} />
      <Card pad={false}>
        <div className="md:overflow-x-auto">
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th>{week.rows[0]?.days.map((c) => <th key={c.day} scope="col" className="md:!px-2">{weekday(c.day)} {Number(c.day.slice(8))}</th>)}</tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {week.rows.map((r) => (
                <tr key={r.id} className={ROW}>
                  <th scope="row" className="block !border-0 !bg-transparent !py-1 !text-sm !font-semibold !normal-case !tracking-normal !text-ink-900 md:table-cell md:min-w-36 md:!border-b md:!py-3 md:align-top">
                    <span className="break-words">{r.name}</span><span className="block text-xs font-normal text-ink-500">{r.number}</span>
                    {r.warn.map((x) => <Badge key={x} tone="amber" className="mt-1 !whitespace-normal">{x}</Badge>)}
                  </th>
                  {r.days.map((c) => {
                    const own = edits[`${r.id} ${c.day}`], mine = own?.was === c.key ? own : undefined, value = mine?.value ?? valueOf(c), at = `${r.id}-${c.day}`;
                    const notes = [value.startsWith("1:") && "Half day", c.holiday !== undefined && `Holiday: ${c.holiday}`, c.leave > 0 && (c.leave > 1 ? "On leave" : "Half on leave"), own && !mine && !busy && "Someone else changed this. Yours wasn’t saved", mine ? "Not saved" : c.state === "draft" ? "Draft" : c.changed && "Changed"].filter(Boolean);
                    return (
                      <td key={c.day} className={cx(CELL, !c.here && "max-md:!hidden")}>
                        <span className="w-14 shrink-0 text-xs text-ink-500 md:hidden" aria-hidden>{weekday(c.day)} {Number(c.day.slice(8))}</span>
                        <div className="min-w-0 flex-1 md:min-w-24">
                          {!c.here ? <span className="text-ink-500" title="Not working here then">—</span> : looks || !c.open ? <span className="block py-1.5 text-ink-500">{said(c)}</span> : (
                            <select className={cx("input !rounded-lg !bg-[right_0.5rem_center] !py-1.5 !pl-2.5 !pr-7 md:!bg-[right_0.25rem_center] md:!pl-2 md:!pr-5 md:!text-xs", mine && "!border-brand-400 bg-brand-50", value === "0" && "text-ink-500")} aria-label={`${r.name}, ${weekday(c.day)} ${showDay(c.day)}`} aria-describedby={notes.length ? at : undefined} value={value} disabled={busy} onChange={(e) => edit(r.id, c, e.target.value)}>
                              {c.state !== "published" && <option value="">Empty</option>}
                              <option value="0">Day off</option>
                              {week.shifts.map((s) => <option key={s.id} value={`2:${s.id}`}>{s.name}</option>)}
                              <option value="2:">Working, no shift</option>
                              <optgroup label="Half the day">
                                {week.shifts.map((s) => <option key={s.id} value={`1:${s.id}`}>{s.name}, half</option>)}
                                <option value="1:">Half, no shift</option>
                              </optgroup>
                            </select>
                          )}
                          {notes.length > 0 && <span id={at} className="mt-1 block break-words text-xs text-ink-500">{notes.join(". ")}</span>}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {week.shifts.length > 0 && <p className="break-words border-t border-ink-100 px-5 py-3 text-xs text-ink-500">{week.shifts.map((s) => `${s.name}: ${saysShift(s)}`).join(". ")}.</p>}
      </Card>
    </div>
  );
}
