import Link from "next/link";
import { lettersOf } from "@/lib/exit/letters";
import { askable, myAsks } from "@/lib/exit/requests";
import { papersOfEmployee } from "@/lib/field/papers";
import { personOn } from "@/lib/people/access";
import { offRole } from "@/lib/people/ours";
import { showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { isOpen, policiesFor, type MyPolicy } from "@/lib/policies/policies";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import AskedPapers from "@/components/AskedPapers";
import Opened from "@/components/Opened";
import { Badge, Card, Empty, Field, fmtDate, PageHeader, Search } from "@/components/ui";
import { askForLetter, takeBackAsk } from "../document-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "My documents" };

const HERE = "/my/documents", ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm";

export default async function MyDocuments({ searchParams: s }: { searchParams: { q?: string; ask?: string; accepted?: string; asked?: string } }) {
  const { user, viewer, id } = await requireEmployee();
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "";
  const agency = viewer.employed && (await offRole([await personOn(id, viewer.today)])).size > 0;
  const [all, found, letters, asks, kinds, papers] = await Promise.all([policiesFor(viewer), q.trim() ? policiesFor(viewer, q) : null, lettersOf(id, true), myAsks(viewer), viewer.employed && !agency ? askable() : [], papersOfEmployee(user, id)]);
  const open = all.filter(isOpen), list = found ?? all.filter((p) => !isOpen(p));
  const pending = asks.filter((a) => a.state !== "DONE");
  return (
    <>
      <PageHeader title="My documents" subtitle="Your company’s policies, and letters about you." />
      {(s.accepted || s.asked) && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{s.accepted ? "Accepted." : "Asked. HR’s answer will be here."}</p>}
      <div className="space-y-6">
        {open.length > 0 && (
          <Card title={`To accept (${open.length})`} pad={false}>
            <ul className="divide-y divide-ink-100">
              {open.map((p) => (
                <li key={p.id} className={ROW}>
                  <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-semibold">{p.name}</span><span className="text-ink-500">Version {p.number}</span></span>
                  {p.due && (p.state === "late" ? <Badge tone="red">Was due {showDay(p.due)}</Badge> : <span className="text-ink-700">By {showDay(p.due)}</span>)}
                  <Link href={`${HERE}/${p.id}`} className="btn-primary btn-sm">Read<span className="sr-only"> {p.name}</span></Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <section aria-label="Policies">
          <h2 className="mb-3 font-display text-lg font-semibold text-ink-900">Policies</h2>
          {all.length === 0 ? <Empty title="Nothing to read yet" body="Policies appear here once HR publishes them." /> : (
            <>
              <Search q={q} placeholder="A word in the policy" />
              {list.length === 0 ? (found ? <Empty title="No policy says that" action={<Link href={HERE} className="btn-outline">Show all</Link>} /> : <p className="text-sm text-ink-500">Everything there is waits above.</p>) : (
                <Card pad={false}>
                  <ul className="divide-y divide-ink-100">
                    {list.map((p) => (
                      <li key={p.id} className={ROW}>
                        <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-semibold">{p.name}</span><span className="text-ink-500">{about(p)}</span></span>
                        <Link href={`${HERE}/${p.id}`} className="btn-outline btn-sm">Read<span className="sr-only"> {p.name}</span></Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
        </section>
        {s.ask && kinds.length > 0 && (
          <Opened>
            <Card title="Ask for a letter" action={<Link href={HERE} className="btn-ghost btn-sm" scroll={false}>Cancel</Link>}>
              <ActionForm action={askForLetter} className="space-y-4">
                <Field label="Letter"><select name="templateId" className="input max-w-md" defaultValue={kinds.length === 1 ? kinds[0].id : ""} required><option value="">Choose</option>{kinds.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
                <Field label="Who is it for? (optional)"><input name="forWhom" className="input max-w-md" maxLength={200} placeholder="State Bank, Pune" autoComplete="off" /></Field>
                <p className="text-sm text-ink-500">HR checks it first. It says what is on your record.</p>
                <Submit pending="Asking…">Ask HR</Submit>
              </ActionForm>
            </Card>
          </Opened>
        )}
        <Card title="Letters" action={kinds.length > 0 && !s.ask && <Link href={`${HERE}?ask=1`} scroll={false} className="btn-outline btn-sm">Ask for a letter</Link>} pad={false}>
          {letters.length + pending.length === 0 ? <p className="p-5 text-sm text-ink-500">{agency ? "You are on an agency’s payroll, so your letters come from the agency." : "No letters yet. One appears here when HR releases it."}</p> : (
            <ul className="divide-y divide-ink-100">
              {pending.map((a) => (
                <li key={a.id} className={ROW}>
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="block break-words font-semibold">{a.template}</span>
                    <span className="break-words text-ink-500">Asked {fmtDate(a.createdAt, false)}{a.forWhom && `, for ${a.forWhom}`}{a.answer && `. HR said: “${a.answer}”`}</span>
                  </span>
                  <Badge tone={a.state === "WAITING" ? "brand" : "gray"}>{a.state === "WAITING" ? "With HR" : "Turned down"}</Badge>
                  {a.state === "WAITING" && <ActionButton action={takeBackAsk.bind(null, a.id)} className="btn-ghost btn-sm">Take back<span className="sr-only"> {a.template}</span></ActionButton>}
                </li>
              ))}
              {letters.toReversed().map((l) => (
                <li key={l.id} className={ROW}>
                  <span className="min-w-0 flex-1 basis-56"><span className="block font-semibold [overflow-wrap:anywhere]">{l.name}</span><span className="text-ink-500">{[l.number && `No. ${l.number}`, fmtDate(l.releasedAt, false)].filter(Boolean).join(" · ")}</span></span>
                  <a href={`/api/employee-files/${l.id}`} className="btn-outline btn-sm">Open<span className="sr-only"> {l.name}</span></a>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {papers.map((p) => <AskedPapers key={p.id} p={p} today={viewer.today} title="Your papers" />)}
      </div>
    </>
  );
}

function about(p: MyPolicy): string {
  const last = p.accepted.at(-1);
  if (!p.applies) return last ? `No longer applies to you. You accepted version ${last.number} on ${showDay(last.on)}.` : "";
  if (isOpen(p)) return `To accept${p.due ? ` by ${showDay(p.due)}` : ""}`;
  return p.state === "accepted" && last ? `Accepted ${showDay(last.on)}` : `Version ${p.number}`;
}
