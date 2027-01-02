import Link from "next/link";
import type { ReactNode } from "react";
import type { ActionResult } from "@/app/console/actions";
import { acceptPaper, askPaperAgain, keepNumbers, paperNotCovered, showNumbers } from "@/app/console/mandate-actions";
import { agreeToPapers, takeBackPapers } from "@/app/my/paper-actions";
import type { Asked, PaperSeen, Papers, StaffNamed } from "@/lib/field/papers";
import { addDays, showDay } from "@/lib/people/fields";
import { ActionButton, ActionForm, Submit } from "./forms";
import PaperNumbers from "./PaperNumbers";
import PaperUpload from "./PaperUpload";
import { Badge, Card, Field, fmtDate } from "./ui";

/** The papers of one person in a mandate (field-hiring FR-B1 to FR-B3): for them, for HR and for a recruiter. papersOf has decided what each of them gets. */
export default function AskedPapers({ p, today, title = "Papers" }: { p: Papers; today: string; title?: string }) {
  if (!p.consent) {
    if (!p.own) return <Card title={title}><p className="text-sm text-ink-700">They haven’t agreed to send papers yet. They do that from their own sign-in, and nobody can do it for them.</p></Card>;
    return <Consent p={p} agree={agreeToPapers.bind(null, p.id, p.words)} />;
  }
  const missing = p.asks.filter((a) => a.missing && !a.excepted).length, expired = p.asks.some((a) => a.expired);
  const stands = !p.asking ? (p.own ? "We don’t need anything more from you." : "Nothing more is asked for.") : missing ? `${missing} still to come.` : expired ? (p.own ? "Something has expired. Please send a newer one." : "Something has expired.") : p.own ? "We have everything we need. HR checks it." : "Everything needed is here.";
  return (
    <Card title={title} pad={false}>
      <div className="space-y-3 border-b border-ink-100 p-5 text-sm text-ink-700">
        <p className="font-semibold text-ink-900">{stands}</p>
        {p.samePan.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-ink-900">The PAN they gave is already known for {p.samePan.map((o, i) => <span key={o.applicationId}>{i > 0 && ", "}<Link href={`/console/mandates/${o.mandateId}/${o.applicationId}`} className="font-semibold text-brand-700 hover:underline">{o.name}</Link></span>)}. Correct whichever is wrong.</p>}
        {p.samePanStaff && <SameStaff of={p.samePanStaff} />}
        <Agreed said={`${p.own ? "You" : "They"} agreed on ${fmtDate(p.consent.at, false)}`} text={p.consent.text} />
        {p.reads && <TwoNumbers id={p.id} open={showNumbers.bind(null, p.id)} keep={p.corrects ? keepNumbers : undefined} />}
      </div>
      <ul className="divide-y divide-ink-100">
        {p.asks.map((a) => (
          <li key={a.id} className="space-y-3 px-5 py-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <h3 className="min-w-0 break-words font-semibold text-ink-900">{a.name}</h3><State a={a} p={p} today={today} />
            </div>
            {p.own && <p className="text-ink-600">{a.why}</p>}
            {a.papers.map((x) => <One key={x.id ?? x.state} a={a} x={x} p={p} does={MANDATE} />)}
            {p.adds && <PaperUpload id={p.id} ask={{ id: a.id, name: a.name }} needed={!a.papers.some((x) => x.state !== "AGAIN")} today={today} own={p.own} has={{ pan: p.hasPan, aadhaar: p.hasAadhaar, dra: !!p.draNumber }} />}
          </li>
        ))}
      </ul>
      {p.own && !p.accepted && (
        <div className="border-t border-ink-100 p-5 text-sm">
          <p className="mb-3 text-ink-700">You can take this back until you accept an offer. Everything you sent is then deleted at once, and we can’t go on with your application until you agree again.</p>
          <ActionButton action={takeBackPapers.bind(null, p.id)} confirm="Take it back? Everything you sent here is deleted at once.">Take it back</ActionButton>
        </div>
      )}
    </Card>
  );
}

/* What a mandate's papers and an employee's own (StaffPapers) have in common. */

type Reader = Pick<Papers, "own" | "answers">;
/** Where a paper is opened, and what HR's buttons do. */
type Does = { at: "/api/papers" | "/api/employee-papers"; accept: (id: string) => Promise<ActionResult>; again: (s: ActionResult, f: FormData) => Promise<ActionResult>; notCovered: (id: string) => Promise<ActionResult> };
const MANDATE: Does = { at: "/api/papers", accept: acceptPaper, again: askPaperAgain, notCovered: paperNotCovered };

export function Consent({ p, agree }: { p: { words: string; asks: { id: string; name: string; why: string; required: boolean }[] }; agree: () => Promise<ActionResult> }) {
  return (
    <Card title="Before you send anything">
      <p className="mb-4 text-sm text-ink-700">Please read this. We ask for these papers only if you agree.</p>
      <p className="mb-5 max-w-prose whitespace-pre-line break-words rounded-lg bg-ink-50 p-4 text-sm text-ink-900">{p.words}</p>
      <p className="mb-2 text-sm font-semibold text-ink-900">What we ask for</p>
      <ul className="mb-6 space-y-2 text-sm">{p.asks.map((a) => <li key={a.id}><span className="font-semibold">{a.name}</span>{!a.required && " (if you have it)"}<span className="block text-ink-600">{a.why}</span></li>)}</ul>
      <ActionButton action={agree} className="btn-primary">I agree</ActionButton>
    </Card>
  );
}
export const Agreed = ({ said, text }: { said: string; text: string }) => <details><summary className="w-fit cursor-pointer">{said}</summary><p className="mt-2 max-w-prose whitespace-pre-line break-words rounded-lg bg-ink-50 p-4">{text}</p></details>;

/** Whom else in the company this PAN belongs to. Outside the reader's own people it says only that there is someone. */
export function SameStaff({ of }: { of: StaffNamed }) {
  if (!of.people.length && !of.hidden) return null;
  return (
    <p className="rounded-lg bg-amber-50 px-3 py-2 text-ink-900">The PAN they gave is already known for {of.people.map((o, i) => <span key={o.id}>{i > 0 && ", "}<Link href={`/console/employees/${o.id}`} className="font-semibold text-brand-700 hover:underline">{o.name}</Link></span>)}
      {of.hidden && `${of.people.length ? ", and " : ""}someone you don’t look after. A Company Admin can see who`}. Correct whichever is wrong.</p>
  );
}

/** `keep`: for who may correct them. */
export function TwoNumbers({ id, open, keep }: { id: string; open: () => Promise<ActionResult>; keep?: Does["again"] }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
      <PaperNumbers key={Date.now()/* hidden again after every save */} open={open} />
      {keep && <details className="min-w-0 py-1.5"><summary className="cursor-pointer">Correct them</summary>
        <ActionForm action={keep} className="mt-3 max-w-md">
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="PAN"><input name="pan" className="input uppercase" maxLength={10} autoComplete="off" /></Field>
            <Field label="Aadhaar’s last four"><input name="last4" className="input" inputMode="numeric" pattern="\d{4}" maxLength={4} title="Four digits" autoComplete="off" /></Field>
          </div>
          <div className="mt-3"><Submit className="btn-outline btn-sm">Save</Submit></div>
        </ActionForm>
      </details>}
    </div>
  );
}

export function State({ a, p, today }: { a: Pick<Asked, "papers" | "expired" | "required"> & { excepted?: boolean }; p: Reader; today: string }) {
  const has = (s: PaperSeen["state"]) => a.papers.some((x) => x.state === s), until = a.papers[0]?.expiresOn;
  if (has("WAITING")) return <Badge tone="brand">{p.answers ? "To check" : "Sent"}</Badge>;
  if (has("ACCEPTED")) return a.expired ? <Badge tone="red">Expired</Badge> : until && until <= addDays(today, 30) ? <Badge tone="amber">Expires soon</Badge> : <Badge tone="green">Accepted</Badge>;
  if (has("AGAIN")) return <Badge tone="red">{p.own ? "Send it again" : "Asked for again"}</Badge>;
  if (a.excepted) return <Badge>Can come later</Badge>;
  return a.required ? <Badge tone="amber">Missing</Badge> : <Badge>If {p.own ? "you" : "they"} have it</Badge>;
}

/** `children`: what else may be done with this paper, beside asking for it again. */
export function One({ a, x, p, does, children }: { a: Pick<Asked, "id" | "name" | "papers">; x: PaperSeen; p: Reader; does: Does; children?: ReactNode }) {
  const when = `Sent ${fmtDate(x.addedAt, false)}${x.issuedOn ? `, issued ${showDay(x.issuedOn)}` : ""}${x.expiresOn ? `, ${x.expired ? "expired" : "expires"} ${showDay(x.expiresOn)}` : ""}`;
  return (
    <div className="space-y-3">
      <p className="text-ink-600">
        {x.id && x.state !== "AGAIN" && <><a href={`${does.at}/${x.id}`} {...(x.type === "jpg" && { target: "_blank", rel: "noreferrer" })} className="font-semibold text-brand-700 hover:underline">{a.papers.length > 1 && x.state === "WAITING" ? "Open the newer one" : "Open"}<span className="sr-only"> {a.name}</span></a>. </>}{when}.
      </p>
      {x.state === "AGAIN" && <p className="break-words rounded-lg bg-rose-50 px-3 py-2 text-rose-800">{x.why}</p>}
      {p.answers && x.id && x.state === "WAITING" && (
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          {!x.expired && <ActionButton action={does.accept.bind(null, x.id)} className="btn-primary btn-sm">Accept<span className="sr-only"> {a.name}</span></ActionButton>}
          {a.id.startsWith("aadhaar-") && <ActionButton action={does.notCovered.bind(null, x.id)} confirm="Delete this picture now and ask for it again?">Not covered</ActionButton>}
        </div>
      )}
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 empty:hidden">
        {p.answers && x.id && x.state !== "AGAIN" && !(x.state === "ACCEPTED" && (x.expired || a.papers.some((y) => y.state === "WAITING"))) && (
          <details><summary className="w-fit cursor-pointer text-ink-700">Ask for it again<span className="sr-only">: {a.name}</span></summary>
            <ActionForm action={does.again} className="mt-3 max-w-md">
              <input type="hidden" name="id" value={x.id} />
              <Field label="Why" hint={`The person reads this.${a.id.startsWith("aadhaar-") ? " This picture is deleted now." : ""}`}><input name="why" className="input" maxLength={300} required autoComplete="off" /></Field>
              <div className="mt-3"><Submit className="btn-outline btn-sm">Ask again</Submit></div>
            </ActionForm>
          </details>
        )}
        {children}
      </div>
    </div>
  );
}
