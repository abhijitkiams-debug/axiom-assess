import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { showDay } from "@/lib/people/fields";
import { membersOf, readRules } from "@/lib/people/groups";
import { requirePeople } from "@/lib/people/guard";
import { acceptances, ACCEPT_LABEL, everyYes, mayPublish, policyList, readPolicy, type AcceptRow, type YesRow } from "@/lib/policies/policies";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { OfferUpload } from "@/components/OfferForm";
import Opened from "@/components/Opened";
import PolicyForm from "@/components/PolicyForm";
import PolicyText from "@/components/PolicyText";
import { Badge, Card, Empty, Facts, Field, PageHeader, Pager, pageOf, Search, Tabs } from "@/components/ui";
import { publishPolicy, savePolicyDetails, setPolicyRetired, throwAwayDraft } from "../../policy-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Policy" };

const PAGE = 50, STATES = ["late", "waiting", "accepted"] as const;
type Query = { do?: string; version?: string; tab?: string; q?: string; page?: string; paper?: string; saved?: string; reached?: string };
const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;

/** One policy for HR: its draft, who has accepted it among the people they look after, and every version. */
export default async function PolicyPage({ params, searchParams: s }: { params: { id: string }; searchParams: Query }) {
  const { viewer } = await requirePeople("LETTERS", "SEE");
  const [p] = await policyList(viewer, params.id);
  if (!p) notFound();
  const writes = mayPublish(viewer), base = `/console/policies/${p.id}`, { draft } = p;
  const wanted = p.versions.find((x) => x.id === s.version), last = p.versions.at(-1);
  const [rows, yes, group, text, old, groups] = await Promise.all([
    acceptances(viewer, p.id),
    everyYes(viewer, p.id),
    writes && p.group ? prisma.peopleGroup.findUnique({ where: { id: p.group.id }, select: { rules: true } }) : null,
    draft ? readPolicy(viewer, p.id, draft.id) : writes && last && s.do === "draft" ? readPolicy(viewer, p.id, last.id) : null, // a new version starts from the last one
    wanted ? readPolicy(viewer, p.id, wanted.id) : null,
    writes ? prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [],
  ]);
  const reach = writes && draft ? await membersOf(viewer, readRules(group?.rules)) : null;
  const editing = writes && !p.retired && s.do === "draft", start = draft ?? last;
  const reached = /^\d{1,7}$/.test(s.reached ?? "") ? Number(s.reached) : null;
  const cancel = <Link href={base} className="btn-ghost btn-sm" scroll={false}>Cancel</Link>;
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3 break-words">{p.name}{p.retired && <Badge>Retired</Badge>}</span>}
        subtitle={`For ${p.group?.name ?? "everyone"}.${p.now ? ` Version ${p.now.number}, from ${showDay(p.now.startsOn)}.` : " Not published yet."}`}
        actions={<><Link href="/console/policies" className="btn-ghost">Policies</Link>{writes && !draft && !p.retired && <Link href={`${base}?do=draft`} className="btn-primary">New version</Link>}</>}
      />
      {reached !== null && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Published. It reaches {people(reached)}.</p>}
      {s.saved && !s.do && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="space-y-6">
        {editing && (
          <Opened key="draft">
            <Card title={draft ? `Edit the draft of version ${draft.number}` : `Version ${(last?.number ?? 0) + 1}`} action={cancel}>
              <PolicyForm id={p.id} later={!!last} groups={groups} today={viewer.today} draft={{
                body: text?.fileName ? "" : text?.body ?? "", fileName: draft?.fileName ?? null,
                startsOn: draft && draft.startsOn > viewer.today ? draft.startsOn : viewer.today,
                mustAccept: start?.mustAccept ?? true, days: start?.days ?? 14, again: draft?.again ?? true, reviewOn: draft?.reviewOn ?? null,
              }} />
            </Card>
          </Opened>
        )}
        {draft && text && !editing && (
          <Card title={`Draft of version ${draft.number}`} action={!p.retired && <Link href={`${base}?do=draft`} scroll={false} className="btn-outline btn-sm">Edit</Link>}>
            {text.fileName
              ? <><a href={`/api/policy-files/${draft.id}`} className="btn-outline max-w-full whitespace-normal [overflow-wrap:anywhere]">Open {text.fileName}</a>{!text.body && <p className="mt-2 text-sm text-ink-500">Axiom could read no text in this PDF, so people find it by its name only.</p>}</>
              : <div className="max-h-[32rem] overflow-y-auto" tabIndex={0} role="region" aria-label="The draft"><PolicyText body={text.body} /></div>}
            <div className="mt-6 border-t border-ink-100 pt-5">
              <Facts rows={[
                ["Starts", showDay(draft.startsOn)],
                ["Accepting", draft.mustAccept ? `Within ${draft.days} days${last && !draft.again ? ". People who accepted an earlier version aren’t asked again, and those who are already asked keep their day" : ""}` : "Not needed"],
                ["Look at it again", draft.reviewOn && showDay(draft.reviewOn)],
                ["Reaches today", reach && (reach.total ? `${people(reach.total)}: ${reach.names.join(", ")}${reach.total > reach.names.length ? " and more" : ""}` : "Nobody")],
              ]} />
              <div className="mt-5 flex flex-wrap items-start gap-2">
                <ActionForm action={publishPolicy}>
                  <input type="hidden" name="id" value={p.id} /><input type="hidden" name="draftId" value={draft.id} /><input type="hidden" name="seen" value={draft.updatedAt.toISOString()} />
                  <Submit pending="Publishing…" confirm={`Publish version ${draft.number}? A published version can’t be changed, only followed by a new one.`}>Publish</Submit>
                </ActionForm>
                <ActionButton action={throwAwayDraft.bind(null, p.id)} className="btn-ghost" confirm={last ? "Throw this draft away? What is published stays." : `Throw away ${p.name}? It was never published.`}>Throw away</ActionButton>
              </div>
            </div>
          </Card>
        )}
        {wanted && old && (
          <Opened key={wanted.id}>
            <Card title={`Version ${wanted.number}, from ${showDay(wanted.startsOn)}`} action={cancel}><PolicyText body={old.body} /></Card>
          </Opened>
        )}
        {(yes.length > 0 || (p.now?.mustAccept && !p.retired)) && <Accepting rows={rows} yes={yes} s={s} base={base} id={p.id} today={viewer.today} mine={viewer.employed} />}
        {p.versions.length > 0 && (
          <Card title="Versions" pad={false}>
            <ul className="divide-y divide-ink-100">
              {p.versions.toReversed().map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-56"><span className="block font-semibold">Version {x.number}, from {showDay(x.startsOn)}</span><span className="text-ink-500">{x.mustAccept ? `To accept within ${x.days} days` : "To read only"}{x.reviewOn && `. Look at it again on ${showDay(x.reviewOn)}`}</span></span>
                  {x.fileName ? <a href={`/api/policy-files/${x.id}`} className="btn-ghost btn-sm">Open<span className="sr-only"> version {x.number}</span></a> : <Link href={`${base}?version=${x.id}`} scroll={false} className="btn-ghost btn-sm">Read<span className="sr-only"> version {x.number}</span></Link>}
                </li>
              ))}
            </ul>
          </Card>
        )}
        {writes && (
          <Card title="Name and who it is for">
            <ActionForm action={savePolicyDetails}>
              <input type="hidden" name="id" value={p.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name"><input name="name" className="input" maxLength={80} defaultValue={p.name} required /></Field>
                <Field label="Who it is for"><select name="groupId" className="input" defaultValue={p.group?.id ?? ""}><option value="">Everyone</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
              </div>
              <p className="mt-3 text-sm text-ink-500">This counts at once. People it newly reaches get their days from today.</p>
              <div className="mt-4"><Submit className="btn-outline">Save</Submit></div>
            </ActionForm>
            {last && <div className="mt-5 border-t border-ink-100 pt-5"><ActionButton action={setPolicyRetired.bind(null, p.id, !p.retired)} className="btn-ghost" confirm={p.retired ? `Bring back ${p.name}? People are asked again, with their days from today.` : `Retire ${p.name}? Nobody is asked any more. What was accepted stays.`}>{p.retired ? "Bring back" : "Retire this policy"}</ActionButton></div>}
          </Card>
        )}
      </div>
    </>
  );
}

/** `rows`: where people stand today. `yes`: every acceptance, also of those who left or for a version that no longer counts. */
function Accepting({ rows, yes, s, base, id, today, mine }: { mine: boolean; rows: AcceptRow[]; yes: YesRow[]; s: Query; base: string; id: string; today: string }) {
  const count = (k: string) => (k === "all" ? yes.length : rows.filter((r) => r.state === k).length);
  const tabs = [...(rows.length ? STATES : []), ...(yes.length ? ["all" as const] : [])];
  const tab = tabs.find((k) => k === s.tab) ?? tabs.find((k) => count(k)) ?? "waiting";
  const q = typeof s.q === "string" ? s.q.slice(0, 120).trim() : "", low = q.toLowerCase(), page = pageOf(s.page), from = (page - 1) * PAGE;
  const match = (r: { name: string; number: string }) => !q || r.name.toLowerCase().includes(low) || r.number.toLowerCase().includes(low);
  const found = tab === "all" ? [] : rows.filter((r) => r.state === tab && match(r)), proof = tab === "all" ? yes.filter(match) : [], total = found.length + proof.length;
  const label: Record<string, string> = Object.fromEntries(tabs.map((k) => [k, `${k === "all" ? "Every acceptance" : ACCEPT_LABEL[k]} (${count(k)})`]));
  const signer = rows.find((r) => r.employeeId === s.paper && r.manage && r.state !== "accepted");
  return (
    <section aria-label="Who has accepted">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-lg font-semibold text-ink-900">Who has accepted</h2>{tabs.length > 0 && <Link href={`/api/export/policies?policy=${id}`} className="btn-ghost btn-sm">Download</Link>}</div>
      {tabs.length === 0 ? <Empty title="Nobody has to accept it yet" body="It has not started, or it reaches nobody you look after." /> : (
        <>
          {signer && (
            <Opened key={signer.employeeId}>
              <Card title={`${signer.name} signed on paper`} action={<Link href={`${base}?tab=${tab}`} scroll={false} className="btn-ghost btn-sm">Cancel</Link>} className="mb-6">
                <OfferUpload url="/api/policy-files" hidden={{ what: "paper", employeeId: signer.employeeId, versionId: signer.versionId }} button="Record it" to={`${base}?saved=1&tab=accepted`}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Day they signed"><input name="on" type="date" className="input" max={today} required /></Field>
                    <Field label="Scan or photo, up to 5 MB"><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block w-full text-sm" required /></Field>
                  </div>
                  <p className="mt-3 text-sm text-ink-500">It has to be the version in force now, with their signature. Your name is kept with it.</p>
                </OfferUpload>
              </Card>
            </Opened>
          )}
          {mine && tab !== "all" && <p className="mb-3 text-sm text-ink-500">You aren’t in this list. What you have to accept is under My documents.</p>}
          <Tabs items={tabs.map((k) => ({ href: `${base}?tab=${k}`, label: label[k] }))} active={label[tab]} />
          {count(tab) > PAGE && <Search q={q} placeholder="Name or number" tab={tab} />}
          {total === 0 ? <Empty title={q ? "Nobody matches" : { late: "Nobody is late", waiting: "Nobody is waiting", accepted: "Nobody has accepted yet", all: "Nobody has accepted yet" }[tab]} /> : (
            <Card pad={false}>
              <ul className="divide-y divide-ink-100">
                {proof.slice(from, from + PAGE).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-56"><Link href={`/console/employees/${r.employeeId}`} className="break-words font-semibold hover:underline">{r.name}</Link> <span className="text-ink-500">{r.number}</span></span>
                    {r.left && <Badge>Left</Badge>}
                    <span className="text-ink-700">Version {r.version}, {showDay(r.on)}{r.way === "PAPER" && ", on paper"}</span>
                    {r.way === "PAPER" && <a href={`/api/policy-files/${r.id}`} className="btn-ghost btn-sm">Signed copy<span className="sr-only"> of {r.name}, version {r.version}</span></a>}
                  </li>
                ))}
                {found.slice(from, from + PAGE).map((r) => (
                  <li key={r.employeeId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-56"><Link href={`/console/employees/${r.employeeId}`} className="break-words font-semibold hover:underline">{r.name}</Link> <span className="text-ink-500">{r.number}</span></span>
                    {r.joinedSince && <Badge>Joined since</Badge>}
                    {!r.signIn && r.state !== "accepted" && <Badge tone="amber">No sign-in</Badge>}
                    <span className={r.state === "late" ? "text-rose-700" : "text-ink-700"}>{r.on ? `${r.yesTo === r.version ? "" : `Version ${r.yesTo}, `}${showDay(r.on)}${r.way === "PAPER" ? ", on paper" : ""}` : r.due && `${r.state === "late" ? "Was due" : "By"} ${showDay(r.due)}`}</span>
                    {r.manage && r.way === "PAPER" && <a href={`/api/policy-files/${r.acceptanceId}`} className="btn-ghost btn-sm">Signed copy<span className="sr-only"> of {r.name}</span></a>}
                    {r.manage && r.state !== "accepted" && <Link href={`${base}?tab=${tab}&paper=${r.employeeId}`} scroll={false} className="btn-ghost btn-sm">Signed on paper<span className="sr-only">: {r.name}</span></Link>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Pager page={page} total={total} size={PAGE} link={(n) => `${base}?${new URLSearchParams({ tab, ...(q && { q }), page: String(n) })}`} />
        </>
      )}
    </section>
  );
}
