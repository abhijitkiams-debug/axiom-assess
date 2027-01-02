import Link from "next/link";
import { isHiringAdmin } from "@/lib/access";
import { fixesFor } from "@/lib/attendance/fixes";
import { swapsFor } from "@/lib/attendance/rosters";
import { inboxFor } from "@/lib/frame";
import { homeFor, homeViewer, howLate, inOrder } from "@/lib/home/lines";
import { isKind, KINDS, type Kind } from "@/lib/inbox";
import { waitingFor } from "@/lib/leave/requests";
import { PAGE } from "@/lib/people/access";
import { viewerOf } from "@/lib/people/guard";
import type { SessionUser } from "@/lib/session";
import FixApprovals, { SwapApprovals } from "./FixApprovals";
import { withQuery } from "./HomeFilters";
import { OpenRows } from "./HomeRows";
import InboxList from "./InboxList";
import LeaveApprovals from "./LeaveApprovals";
import { Card, cx, Empty, PageHeader, pageOf, Pager, Tabs } from "./ui";

const n = (x: number) => x.toLocaleString("en-IN");
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const SUBTITLE = "Late first, then what has waited longest.";

/** The same Inbox under /my and in the console (easy-to-use FR-5, FR-6). `path`: which of the two this is. */
export default async function Inbox({ u, path, s }: { u: SessionUser; path: string; s: Record<string, string | string[] | undefined> }) {
  const both = path === "/console/inbox" && (isHiringAdmin(u) || u.role === "STAFF"); // who has a dashboard
  const { rows, failed } = await inboxFor(u), all = both && s.view === "all", page = pageOf(s.page);
  const tabs = both && <Tabs active={all ? "All open" : `For you (${n(rows.length)})`} items={[{ href: path, label: `For you (${n(rows.length)})` }, { href: `${path}?view=all`, label: "All open" }]} />;
  return (
    <>
      <PageHeader title="Inbox" subtitle={all ? "Everything open, with whom it waits for. Late first." : SUBTITLE} />
      {tabs}
      {all ? <AllOpen u={u} path={path} kind={s.kind} page={page} /> : <ForYou u={u} path={path} rows={rows} failed={failed} kind={isKind(s.kind) ? s.kind : null} page={page} />}
    </>
  );
}

async function ForYou({ u, path, rows, failed, kind, page: asked }: { u: SessionUser; path: string; kind: Kind | null; page: number } & Awaited<ReturnType<typeof inboxFor>>) {
  const counts = Map.groupBy(rows, (r) => r.kind), shown = kind ? counts.get(kind) ?? [] : rows, page = Math.min(asked, Math.max(1, Math.ceil(shown.length / PAGE)));
  // Kept when it is empty, so that "Approved." is still read after the last answer.
  const v = (kind === "leave" || kind === "fix" || kind === "swap") && !failed.includes(kind) ? await viewerOf(u) : null;
  return (
    <>
      <Failed names={failed.map((k) => KINDS[k])} />
      <Kinds path={path} kind={kind} items={(Object.keys(KINDS) as Kind[]).flatMap((k) => (counts.has(k) ? [{ key: k, label: KINDS[k], n: counts.get(k)!.length }] : []))} />
      {/* One kind alone is its own list of today, with its ticks, its notes and who else is away. */}
      {v && kind === "leave" ? <LeaveApprovals rows={await waitingFor(v)} /> : v && kind === "fix" ? <FixApprovals rows={await fixesFor(v)} /> : v && kind === "swap" ? <SwapApprovals rows={await swapsFor(v)} /> : (
        <>
          <InboxList title={`${n(shown.length)} waiting`} rows={shown.slice((page - 1) * PAGE, page * PAGE).map((r) => ({ ...r, of: KINDS[r.kind], lateSays: howLate(r) }))} />
          <Pager page={page} total={shown.length} size={PAGE} link={(p) => withQuery(path, { kind: kind ?? undefined, page: String(p) })} />
        </>
      )}
      {!shown.length && (kind ? !failed.includes(kind) && kind !== "leave" && <div className="mt-4"><Empty title={`${KINDS[kind]}: nothing waits`} body="What else waits for you is under Everything." action={<Link href={path} className="btn-outline">Show everything</Link>} /></div>
        : !failed.length &&<Empty title="Nothing waits for you" body="Requests, tasks and messages show here as they come." />)}
    </>
  );
}

/** The dashboard's lines in one list, so nothing open is only found there. */
async function AllOpen({ u, path, kind, page }: { u: SessionUser; path: string; kind: unknown; page: number }) {
  const lines = await homeFor(await homeViewer(u), {}), one = lines.find((l) => l.line.key === kind);
  const rows = (one ? [one] : lines).flatMap(({ line, rows: of }) => (of ?? []).map((r) => ({ ...r, kind: upper(line.one) }))).sort(inOrder), late = rows.filter((r) => r.late).length;
  return (
    <>
      <Failed names={lines.filter((l) => !l.rows).map((l) => upper(l.line.many))} />
      <Kinds path={path} view="all" kind={one?.line.key ?? null} items={lines.flatMap(({ line, rows: of }) => (of ? [{ key: line.key, label: upper(line.many), n: of.length }] : []))} />
      {rows.length > 0 ? <Card title={`${n(rows.length)} open${late ? `, ${n(late)} late` : ""}`} pad={false}><OpenRows rows={rows.slice((page - 1) * PAGE, page * PAGE)} /></Card> : <Empty title="Nothing is open" body="What waits for an answer, a decision or a date shows here, with who has it." />}
      <Pager page={page} total={rows.length} size={PAGE} link={(p) => withQuery(path, { view: "all", kind: one?.line.key, page: String(p) })} />
    </>
  );
}

const Failed = ({ names }: { names: string[] }) => names.length > 0 && <p role="alert" className="mb-6 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Couldn’t be read just now, so not shown: {names.join(", ")}. Try again in a moment.</p>;

/** One kind, or everything. Kept in the address. */
function Kinds({ path, view, kind, items }: { path: string; view?: string; kind: string | null; items: { key: string; label: string; n: number }[] }) {
  if (items.length < 2 && !kind) return null;
  const pill = (key: string | null, label: string) => (
    <Link key={key ?? ""} href={withQuery(path, { view, kind: key ?? undefined })} aria-current={kind === key ? "true" : undefined}
      className={cx("inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:min-h-9", kind === key ? "bg-brand-50 text-brand-700" : "text-ink-600 hover:bg-ink-100")}>{label}</Link>
  );
  return <nav aria-label="Kinds" className="mb-6 flex flex-wrap gap-1">{pill(null, "Everything")}{items.map((i) => pill(i.key, `${i.label} ${n(i.n)}`))}</nav>;
}
