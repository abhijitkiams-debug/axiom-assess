import Link from "@/components/Link";
import { moves, whyLabel, type Group, type Move, type Moves } from "@/lib/exit/numbers";
import { PAGE, type Viewer } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { addDays, isDay, showDay } from "@/lib/people/fields";
import Opened from "@/components/Opened";
import { Card, cx, Empty, Field, Pager, pageOf } from "@/components/ui";

const BY = { month: "Month", entity: "Legal entity", department: "Department", why: "Why they left" } as const;
type By = keyof typeof BY;
const LISTS = { joined: "Joined", left: "Left", start: "Here at the start", end: "Here at the end", offRole: "Off-role at the end" } as const;
type List = keyof typeof LISTS;
export type NumbersQuery = Partial<Record<"from" | "to" | "list" | "page" | By, string>>;

/** Joiners, leavers and the share that left. Every number opens the list it was counted from. */
export default async function Numbers({ viewer, s }: { viewer: Viewer; s: NumbersQuery }) {
  const from = isDay(s.from) ? s.from : `${addDays(viewer.today, -334).slice(0, 7)}-01`, to = isDay(s.to) ? s.to : viewer.today;
  const by = (Object.keys(BY) as By[]).find((k) => typeof s[k] === "string" && s[k]);
  const list = s.list && s.list in LISTS ? (s.list as List) : null;
  let m: Moves, one: Moves;
  try {
    m = await moves(viewer, { from, to });
    one = by && list ? await moves(viewer, { from, to, [by]: s[by]!.slice(0, 80) }) : m;
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return <><Dates from={from} to={to} /><p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{e.message}</p></>;
  }
  const link = (l: List, more: Record<string, string> = {}) => `/console/exits?${new URLSearchParams({ tab: "numbers", from, to, list: l, ...more })}`;
  const n = (count: number, l: List, about: string, more?: Record<string, string>) => (count ? <Link href={link(l, more)} scroll={false} className="font-semibold text-brand-700 hover:underline">{count.toLocaleString("en-IN")}<span className="sr-only"> {about}</span></Link> : <span className="text-ink-500">0</span>);
  const shown: Move[] = !list ? [] : list === "start" ? one.atStart : list === "end" ? one.atEnd : one[list];
  const page = pageOf(s.page), label = by && one.by[by].find((g) => g.key === s[by])?.label;
  const table = (k: By, rows: Group[]) => (
    <Card key={k} title={BY[k]} pad={false}>
      {rows.length === 0 ? <p className="p-5 text-sm text-ink-500">Nobody.</p> : (
        <table className="w-full text-sm tabular-nums">
          <thead><tr className="text-left text-xs text-ink-500"><th scope="col" className="px-5 py-2 font-semibold">{BY[k]}</th>{k !== "why" && <th scope="col" className="px-3 py-2 text-right font-semibold">Joined</th>}<th scope="col" className="px-5 py-2 text-right font-semibold">Left</th></tr></thead>
          <tbody className="divide-y divide-ink-100 border-t border-ink-100">
            {rows.map((g) => <tr key={g.key}><th scope="row" className="break-words px-5 py-2 text-left font-normal">{g.label}</th>{k !== "why" && <td className="px-3 py-2 text-right">{n(g.joined, "joined", `joined, ${g.label}`, { [k]: g.key })}</td>}<td className="px-5 py-2 text-right">{n(g.left, "left", `left, ${g.label}`, { [k]: g.key })}</td></tr>)}
          </tbody>
        </table>
      )}
    </Card>
  );
  return (
    <>
      <Dates from={from} to={to} />
      <p className="mb-6 text-sm"><Link href={`/api/export/exits?${new URLSearchParams({ from, to })}`} className="font-semibold text-brand-700 hover:underline">Download these lists and every exit</Link></p>
      <Card className="mb-6">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
          {([["At the start", n(m.start, "start", "here at the start")], ["Joined", n(m.joined.length, "joined", "joined")], ["Left", n(m.left.length, "left", "left")], ["At the end", n(m.end, "end", "here at the end")], ["Share that left", m.share === null ? "—" : `${m.share}%`]] as const).map(([k, v]) => <div key={k}><dt className="text-ink-500">{k}</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-ink-900">{v}</dd></div>)}
        </dl>
        <p className="mt-4 text-sm text-ink-500">The share is those who left, against the average of the start and the end. Someone counts as left once their last day has passed.{m.offRole.length > 0 && <> These are your own people; {n(m.offRole.length, "offRole", "off-role at the end")} more were off-role at the end, on an agency’s payroll.</>}</p>
      </Card>
      {list && (
        <Opened key={`${list} ${by ?? ""} ${by ? s[by] : ""}`}>
          <Card title={[LISTS[list], label].filter(Boolean).join(": ")} action={<Link href={`/console/exits?${new URLSearchParams({ tab: "numbers", from, to })}`} scroll={false} className="btn-ghost btn-sm">Close</Link>} pad={false} className="mb-6">
            {shown.length === 0 ? <p className="p-5 text-sm text-ink-500">Nobody.</p> : (
              <ul className="divide-y divide-ink-100">
                {shown.slice((page - 1) * PAGE, page * PAGE).map((r) => (
                  <li key={r.periodId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <span className="min-w-0 break-words"><Link href={r.exitId && list === "left" ? `/console/exits/${r.exitId}` : `/console/employees/${r.employeeId}`} className="font-semibold hover:underline">{r.name}</Link> <span className="text-ink-500">{[r.number, m.place(r.entity), m.place(r.department)].join(" · ")}</span></span>
                    <span className="text-ink-700">{list === "left" ? `${showDay(r.day)}. ${whyLabel(r.why)}` : `Joined ${showDay(r.day)}`}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Pager page={page} total={shown.length} size={PAGE} link={(p) => link(list, { ...(by && { [by]: s[by]! }), page: String(p) })} />
        </Opened>
      )}
      {m.joined.length + m.left.length === 0 ? <Empty title="Nobody joined or left" body="Try a longer time." /> : <div className={cx("grid items-start gap-6 lg:grid-cols-2", list && "mt-6")}>{(Object.keys(BY) as By[]).map((k) => table(k, m.by[k]))}</div>}
    </>
  );
}

const Dates = ({ from, to }: { from: string; to: string }) => (
  <form className="mb-4 flex flex-wrap items-end gap-3">
    <input type="hidden" name="tab" value="numbers" />
    <Field label="From"><input key={from} type="date" name="from" className="input" defaultValue={from} required /></Field>
    <Field label="To"><input key={to} type="date" name="to" className="input" defaultValue={to} required /></Field>
    <button className="btn-dark">Show</button>
  </form>
);
