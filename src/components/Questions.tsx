import Link from "@/components/Link";
import { handQuestion } from "@/app/my/help-actions";
import { getHelp } from "@/lib/desks/help-setup";
import { deskQuestions, figures, handChoices, helpWaits, SHOWS, type QuestionView, type Show, type State, type Step } from "@/lib/desks/questions";
import { PAGE, type Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { Files } from "./AskFields";
import { ActionForm, Submit } from "./forms";
import Fresh from "./Fresh";
import Opened from "./Opened";
import SendForm from "./SendForm";
import { Badge, Card, cx, Empty, Facts, Field, PageHeader, Pager, pageOf, Tabs } from "./ui";

/* Questions, for a desk under My desk and for every desk under Desks, and one as the person who asked sees it. lib/desks/questions decides whose they are. */

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
export type QuestionsQuery = Partial<Record<"q" | "show" | "page" | "saved", string>>;
const names = (all: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(all);

/** Where it stands. `mine`: said to the person who asked. */
export const Standing = ({ q, mine }: { q: { state: State; late: boolean; private: boolean; closedOn: string | null }; mine?: boolean }) => (
  <>
    <Badge tone={q.state === "CLOSED" ? "gray" : q.state === "WAITING" ? "amber" : "brand"}>{q.state === "CLOSED" ? "Closed" : q.state === "WAITING" ? (mine ? "Waiting for you" : "Waiting for them") : "Open"}</Badge>
    {q.late && <Badge tone="red">{q.state === "CLOSED" ? "Was late" : "Late"}</Badge>}
    {q.private && <Badge tone="amber">Private</Badge>}
  </>
);

/** The two halves of My desk. The number is what waits for this person. */
export async function DeskTabs({ viewer, active }: { viewer: Viewer; active: "Items" | "Questions" }) {
  const n = (await helpWaits(viewer)).length, questions = n ? `Questions (${n})` : "Questions";
  return <Tabs active={active === "Items" ? active : questions} items={[{ href: "/my/desk", label: "Items" }, { href: "/my/desk/questions", label: questions }]} />;
}

/** `base`: this page; a question is at `base` and its id. */
export async function QuestionList({ viewer, s, base }: { viewer: Viewer; s: QuestionsQuery; base: string }) {
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "", show = (Object.hasOwn(SHOWS, s.show ?? "") ? s.show : "open") as Show, page = pageOf(s.page);
  const { rows, total, counts } = await deskQuestions(viewer, { show, q, page });
  const link = (n: number) => `${base}?${new URLSearchParams({ ...(q && { q }), show, page: String(n) })}`;
  return (
    <>
      {s.saved && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Handed on.</p>}
      <form role="search" className="mb-6 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-56"><span className="label">Who asked</span><input key={q} name="q" type="search" defaultValue={q} className="input" placeholder="Name or number" maxLength={120} /></label>
        <label className="max-sm:basis-full"><span className="label">Show</span><select key={show} name="show" className="input" defaultValue={show}>{(Object.keys(SHOWS) as Show[]).map((k) => <option key={k} value={k}>{SHOWS[k]} ({counts[k].toLocaleString("en-IN")})</option>)}</select></label>
        <button className="btn-dark">Show</button>
      </form>
      {rows.length === 0 ? (q || show !== "open" ? <Empty title="Nothing matches" action={<Link href={base} className="btn-outline">Show all open</Link>} /> : <Empty title="No open questions" body="New ones show up here." />) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Question</th><th scope="col">Who asked</th><th scope="col">With</th><th scope="col">{show === "closed" ? "Closed on" : "Answer due"}</th><th scope="col">State</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((r) => (
                <tr key={r.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`${base}/${r.id}`} className="break-words font-semibold hover:underline">{r.subject ?? "Private question"}</Link><div className="break-words text-xs text-ink-500">{r.kind}, {r.desk}</div></td>
                  <td className={cx(CELL, "break-words")}>{r.asker}</td>
                  <td className={cx(CELL, "break-words")}><span className="md:hidden">With </span>{r.answerer ?? "nobody"}{r.away && r.answerer && <div className="text-xs text-amber-700">Away or gone</div>}</td>
                  <td className={cx(CELL, "whitespace-nowrap", !r.closedOn && !r.due && "max-md:!hidden")}><span className="md:hidden">{r.closedOn ? "Closed " : "Due "}</span>{showDay(r.closedOn ?? r.due)}</td>
                  <td className={CELL}><span className="flex flex-wrap gap-1"><Standing q={r} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={link} />
    </>
  );
}

/** For whoever leads a desk: the last 90 days by kind (FR-C8). */
export async function QuestionFigures({ viewer }: { viewer: Viewer }) {
  const desks = (await figures(viewer)).filter((d) => d.kinds.length);
  if (!desks.length) return null;
  const { months } = await getHelp();
  return (
    <section className="mt-10">
      <h2 className="mb-1 text-lg font-semibold text-ink-900">The last 90 days</h2>
      <p className="mb-4 text-sm text-ink-500">Only you see this. Questions are deleted {months} months after they are closed, and then no longer count.</p>
      {desks.map((d) => (
        <Card key={d.desk} title={d.desk} pad={false} className="mb-6">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${d.desk}, the last 90 days`}>
            <table className="table">
              <thead><tr><th scope="col">Kind</th><th scope="col">Came</th><th scope="col">Closed</th><th scope="col">Working days on average</th><th scope="col">Late</th></tr></thead>
              <tbody>{d.kinds.map((k) => <tr key={k.name}><td className="min-w-32 break-words">{k.name}</td><td>{k.came}</td><td>{k.closed}</td><td>{k.took ?? "—"}</td><td>{k.late}</td></tr>)}</tbody>
            </table>
          </div>
        </Card>
      ))}
    </section>
  );
}

const SAID: Record<Step, string> = { ASKED: "asked", SAID: "wrote", CLOSED: "closed it", REOPENED: "opened it again", REPLY: "replied", WAIT: "asked something back", ANSWER: "answered and closed it", NOTE: "wrote a note", HANDED: "handed it on" };

function Thread({ q }: { q: QuestionView }) {
  return (
    <ol className="space-y-4">
      {q.entries.map((e) => (
        <li key={e.seq} className={cx("rounded-xl border p-4 text-sm", e.step === "NOTE" ? "border-amber-200 bg-amber-50" : "border-ink-100 bg-white")}>
          <p className="flex flex-wrap items-baseline gap-x-2 break-words"><span className="font-medium text-ink-900">{e.mine ? "You" : e.by ?? "Someone who is gone"} {SAID[e.step]}{e.step === "HANDED" && ` to ${[e.to, e.desk].filter(Boolean).join(", ")}`}</span><span className="text-xs text-ink-500">{showDay(e.on)}</span></p>
          {e.step === "NOTE" && <p className="mt-1 text-xs font-medium text-amber-800">Only {e.desk} sees this</p>}
          {e.text && <p className="mt-2 whitespace-pre-wrap break-words text-ink-800">{e.text}</p>}
          {e.files.length > 0 && <ul className="mt-3 space-y-1">{e.files.map((f) => <li key={f.id}><a href={`/api/question-files/${f.id}`} className="break-words font-semibold text-brand-700 hover:underline">{f.name}</a> <span className="text-xs text-ink-500">{Math.max(1, Math.round(f.size / 1024)).toLocaleString("en-IN")} KB</span></li>)}</ul>}
        </li>
      ))}
    </ol>
  );
}

/** One question. `back`: the list it is in; `from`: whether that is under My desk or the console. */
export async function QuestionPage({ viewer, question: q, s, back, from }: { viewer: Viewer; question: QuestionView; s: { do?: string; saved?: string }; back: { href: string; label: string }; from?: "my" | "console" }) {
  const mine = q.as === "asker", closed = q.state === "CLOSED", here = `${back.href}/${q.id}`, can = !mine && !closed, hand = can && s.do === "hand" ? await handChoices(viewer, q) : null;
  const cancel = <Link href={here} scroll={false} className="btn-ghost btn-sm">Cancel</Link>, hidden = <><input type="hidden" name="id" value={q.id} /><input type="hidden" name="seq" value={q.seq} /></>;
  const free = !q.readers.length ? "Nobody at this desk can read it now. HR sees that it waits." : q.private ? `Only ${mine ? "you, " : `${q.asker.name}, `}${names(q.readers)} can read this.` : `Everyone on ${q.desk} can read this, and HR who look after everyone.`;
  return (
    <>
      {q.news && <Fresh />}
      <PageHeader title={<span className="break-words">{q.subject}</span>} subtitle={`${q.kind}, ${q.desk}`}
        actions={<><Link href={back.href} className="btn-ghost">{back.label}</Link>{can && <><Link href={`${here}?do=note`} scroll={false} className="btn-outline">Write a note</Link><Link href={`${here}?do=hand`} scroll={false} className="btn-outline">Hand on</Link></>}</>} />
      {s.saved && !s.do && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Sent.</p>}
      {can && s.do === "note" && (
        <Opened key="note"><Card title="A note for the desk" action={cancel} className="mb-6">
          <SendForm to={back.href} label="Save note">{hidden}<input type="hidden" name="note" value="1" /><Field label="Note" hint={`Only ${q.desk} sees it. ${q.asker.name} never does.`}><textarea name="text" className="input min-h-24" maxLength={5000} required /></Field><div className="mt-4"><Files /></div></SendForm>
        </Card></Opened>
      )}
      {hand && (
        <Opened key="hand"><Card title="Hand on" action={cancel} className="mb-6">
          <ActionForm action={handQuestion}>
            {hidden}<input type="hidden" name="from" value={from} />
            <div className="space-y-4">
              <Field label="To"><select name="to" className="input max-w-md" defaultValue="" required><option value="">Choose</option>
                {hand.people.length > 0 && <optgroup label={q.desk}>{hand.people.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.id === viewer.employeeId ? "Me" : p.name}{p.away && " (away today)"}</option>)}</optgroup>}
                {hand.kinds.length > 0 && <optgroup label="As another kind of question">{hand.kinds.map((k) => <option key={k.id} value={`k:${k.id}`}>{k.name}, {k.desk}</option>)}</optgroup>}
              </select></Field>
              <Field label="Why" hint={`${q.asker.name} sees this. It can stay empty when it goes to someone on ${q.desk}.`}><textarea name="why" className="input min-h-20" maxLength={500} /></Field>
            </div>
            <p className="mt-3 text-sm text-ink-500">The time to answer goes on from the day it was asked. A private question stays private.</p>
            <div className="mt-5"><Submit pending="Handing on…">Hand on</Submit></div>
          </ActionForm>
        </Card></Opened>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Thread q={q} />
          {can && (
            <Card title="Reply"><SendForm to={back.href} label="Send">
              {hidden}
              <div className="space-y-4">
                <Field label={`To ${q.asker.name}`}><textarea name="text" className="input min-h-32" maxLength={5000} required /></Field>
                <Files />
                <Field label="And then"><select key={q.state} name="then" className="input" defaultValue={q.state === "WAITING" ? "WAIT" : ""}><option value="">Keep it open with the desk</option><option value="WAIT">Wait for their answer, and stop the clock</option><option value="CLOSE">Close it: this is the answer</option></select></Field>
              </div>
            </SendForm></Card>
          )}
          {mine && !closed && (
            <Card title="Write back"><SendForm to={back.href} label="Send">
              {hidden}
              <div className="space-y-4">
                <Field label={`To ${q.desk}`}><textarea name="text" className="input min-h-24" maxLength={5000} /></Field>
                <Files />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="then" value="CLOSE" className="mt-0.5 h-4 w-4 accent-brand-600" /> I have what I need. Close this question.</label>
              </div>
            </SendForm></Card>
          )}
          {mine && closed && (q.reopenUntil ? (
            <Card title="Not solved?"><SendForm to={back.href} label="Open again">
              {hidden}
              <div className="space-y-4"><Field label="What is still open" hint={`You can open it again until ${showDay(q.reopenUntil)}.`}><textarea name="text" className="input min-h-24" maxLength={5000} required /></Field><Files /></div>
            </SendForm></Card>
          ) : <p className="text-sm text-ink-500">This was closed more than seven days ago. <Link href="/my/help" className="font-semibold text-brand-700 hover:underline">Ask a new question</Link></p>)}
        </div>
        <div className="space-y-6">
          <Card title="Where it stands">
            <div className="mb-4 flex flex-wrap gap-1"><Standing q={q} mine={mine} /></div>
            <Facts rows={[["With", `${q.answerer?.name ?? "Nobody yet"}${!closed && q.answerer && q.answererAway ? " (away or gone)" : ""}`], ["Asked", showDay(q.askedOn)], closed ? ["Closed", showDay(q.closedOn)] : ["Answer due", q.due ? showDay(q.due) : mine ? "Once you answer" : "Once they answer"]]} />
            <p className="mt-4 text-sm text-ink-500">{free}</p>
          </Card>
          {!mine && <Card title="Who asked"><Facts rows={[["Name", q.asker.name], ["Number", q.asker.number], ["Job", q.asker.job], ["Location", q.asker.location], ["Work email", q.asker.email]]} /></Card>}
        </div>
      </div>
    </>
  );
}
