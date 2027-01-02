import Link from "next/link";
import { notFound } from "next/navigation";
import { askOnceMore, saveAgentWords, saveAnswerers, switchAgent, switchAgentKind } from "@/app/agent-actions";
import { agentPage, type Waits } from "@/lib/agent/desk";
import { agentSetup, answerers, candidateWords } from "@/lib/agent/setup";
import { companyId, prisma } from "@/lib/db";
import { HIRING_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import ToSend from "@/components/ToSend";
import { ToSendNotes } from "@/components/ToSendList";
import { Badge, Card, Empty, Field, PageHeader, pageOf, Pager } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agent" };

/** What the agent needs from the one who answers for it, what it chases, and what it did (agent-chases Part E). */
export default async function Agent({ searchParams: s }: { searchParams: { page?: string; said?: string } }) {
  const u = await requireRole(...HIRING_ROLES), a = await agentPage(u, pageOf(s.page));
  if (!a) notFound();
  const waiting = a.three.n + a.wrong.n + a.yours.n + a.notSent.cards.length, admin = u.role === "SUPER_ADMIN";
  const below = (to: string, label: string) => <a href={`#${to}`} className="font-semibold text-brand-700 hover:underline">{label}</a>;
  return (
    <>
      <PageHeader kicker={<Link href="/console/settings#agent" className="hover:underline">Settings</Link>} title="Agent" subtitle={a.on ? `On since ${showDay(a.since)}. ${a.ran ? `Last ran ${showDay(a.ran.day)} at ${a.ran.time}.` : "It first runs at 9:00."}` : "Off. Switched on, it writes a message each morning to everyone who has something open. A person sends each one."} />
      {a.trouble.map((t) => <p key={t} role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{t}</p>)}
      {(a.named || a.on) ? (
        <ActionForm action={switchAgent} className="mb-8">
          <input type="hidden" name="on" value={a.on ? "no" : "yes"} />
          <Submit className={a.on ? "btn-danger" : "btn-primary"} confirm={a.on ? "Stop the agent? Every list empties now. Started again, it begins at the first message." : "Switch the agent on? From the next 9:00 it writes messages for people here to send."}>{a.on ? "Stop" : "Switch on"}</Submit>
        </ActionForm>
      ) : <p className="mb-8 text-sm text-ink-700">{admin ? <>First name {below("people", "who answers for it")}, and a stand-in.</> : "Company Admin first names who answers for it, and a stand-in."}</p>}

      <div className="space-y-6">
        {a.on && (
          <section aria-labelledby="waits">
            <h2 id="waits" className="mb-4 font-display text-xl font-semibold text-ink-900">Waits for you{waiting > 0 && ` (${waiting})`}</h2>
            <ToSendNotes said={s.said} gone={0} unread={false} />
            {a.unread.length > 0 && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">Couldn’t be checked just now, so not shown: {a.unread.join(", ")}. Try again in a moment.</p>}
            {!waiting && !a.unread.length && <Empty title="Nothing waits for you" body="What nobody answers, sends or can be asked about comes here." />}
            {/* Stays when its last card goes, to say what became of it. */}
            <div className={a.notSent.cards.length ? "mb-6" : undefined}>{a.notSent.cards.length > 0 && <h3 className="mb-3 text-sm font-semibold text-ink-800">Not sent in 2 working days</h3>}<ToSend cards={a.notSent.cards} agent={a.may} /></div>
            <div className="space-y-6">
              <Few title="No answer after 3 messages" list={a.three} note={(x) => `Asked ${x.days.slice(-3).map(showDay).join(", ")}`} again={a.may === "sends" ? "Ask again" : undefined} />
              <Few title="Said to be wrong" list={a.wrong} note={(x) => `By ${x.by ?? "somebody"}`} again={a.may === "sends" ? "Ask again" : undefined} />
              <Few title="Yours" list={a.yours} note={(x) => x.reason!} />
            </div>
          </section>
        )}

        <Card title="What it chases" pad={false}>
          <ul className="divide-y divide-ink-100">
            {a.kinds.map((k) => (
              <li key={k.kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 text-sm">
                <span className="min-w-0 font-medium text-ink-900">{k.name}</span>
                {k.needs ? <span className="text-ink-500">Needs your lawyer’s yes first{admin && <>, {below("words", "below")}</>}</span> : (
                  <ActionForm action={switchAgentKind} className="flex flex-wrap items-center gap-3 [&>div:empty]:hidden [&>div]:mt-0">
                    <input type="hidden" name="kind" value={k.kind} /><input type="hidden" name="on" value={k.on ? "no" : "yes"} />
                    {k.on && <Badge tone="green">On</Badge>}
                    <Submit className="btn-outline btn-sm" confirm={k.on ? `Stop asking about “${k.name}”? Messages that wait lose it, and it starts again at the first one.` : undefined}>{k.on ? "Switch off" : "Switch on"}<span className="sr-only">: {k.name}</span></Submit>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        </Card>

        {admin && <Setup />}

        <Card title="Last 30 days">
          <p className="text-sm text-ink-700">{a.month.asked ? <><b className="tabular-nums text-ink-900">{a.month.asked}</b> asked, <b className="tabular-nums text-ink-900">{a.month.done}</b> done after a message, <b className="tabular-nums text-ink-900">{a.month.not}</b> not.</> : "Nobody was asked yet."}</p>
        </Card>

        <Card title="Log" pad={false} className="min-w-0">
          {!a.log.n ? <p className="p-5 text-sm text-ink-500">No messages yet. Each is kept for 90 days, without its text.</p> : (
            <>
              <ul className="divide-y divide-ink-100">
                {a.log.rows.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <span className="min-w-0 flex-1 basis-64 break-words"><span className="font-semibold text-ink-900">{m.to}</span> <span className="text-ink-500">{m.kinds.join(", ")}</span></span>
                    <span className="text-ink-600">{showDay(m.day)}, for {m.sender} to send. {m.became}.</span>
                  </li>
                ))}
              </ul>
              <div className="px-5 pb-4"><Pager page={a.log.page} total={a.log.n} size={a.log.size} link={(n) => `/console/agent?page=${n}`} /></div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}

/** Who answers for it, and its words for candidates: for the Company Admin alone, whom both actions ask for. */
async function Setup() {
  const [agent, people, company] = await Promise.all([agentSetup(), answerers(), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } })]), words = candidateWords(company.name);
  return (
    <>
      <div id="people" className="scroll-mt-24">
        <Card title="Who answers for it">
          <p className="mb-4 max-w-prose text-sm text-ink-700">What nobody does or sends comes to these two.</p>
          <ActionForm action={saveAnswerers} className="max-w-md space-y-3">
            {([["accountable", "Who answers for it", agent.accountable], ["standIn", "Stand-in, while they are away", agent.standIn]] as const).map(([name, label, now]) => (
              <Field key={name} label={label}><select name={name} className="input" required defaultValue={people.some((p) => p.id === now) ? now! : ""}><option value="">Choose</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            ))}
            {people.length < 2 && <p className="text-sm text-ink-700">It takes two people who manage everyone’s records. Give a second person that access first.</p>}
            <Submit>Save people</Submit>
          </ActionForm>
        </Card>
      </div>
      <div id="words" className="scroll-mt-24">
        <Card title="Its words for candidates">
          <ActionForm action={saveAgentWords}>
            <input type="hidden" name="yes" value={agent.words ? "no" : "yes"} />
            <p className="max-w-prose text-sm text-ink-700">{agent.words ? <>Your lawyer’s yes is noted since {showDay(agent.words)}. Candidates agree to these words when they apply:</> : "Candidates are written to only once they agreed to these words. Show them to your lawyer first. From your yes on, they stand where candidates apply:"}</p>
            <p className="mb-4 mt-2 max-w-prose rounded-xl bg-ink-50 px-4 py-3 text-sm text-ink-800">{words}</p>
            <Submit className="btn-outline" confirm={agent.words ? "Take it back? Candidates are not written to, and new ones aren’t asked." : `Did your lawyer agree to these words?\n\n${words}`}>{agent.words ? "Take it back" : "My lawyer agreed to these words"}</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

function Few({ title, list, note, again }: { title: string; list: { items: Waits[]; n: number }; note: (x: Waits) => string; again?: string }) {
  if (!list.n) return null;
  return (
    <Card title={list.n > list.items.length ? `${title}: the first ${list.items.length} of ${list.n}` : title} pad={false}>
      <ul className="divide-y divide-ink-100">
        {list.items.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 text-sm">
            <span className="min-w-0 flex-1 basis-64 break-words"><Link href={x.href} className="font-semibold text-ink-900 hover:underline">{x.thing}</Link> <span className="text-ink-500">{[x.what, x.detail, x.who && x.who !== x.thing ? `with ${x.who}` : null].filter(Boolean).join(" · ")}</span></span>
            <span className="flex flex-wrap items-center gap-3 text-ink-600">{note(x)}{again && <ActionButton action={askOnceMore.bind(null, x.id)}>{again}<span className="sr-only">: {x.thing}, {x.what}</span></ActionButton>}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
