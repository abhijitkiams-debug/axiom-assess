import Link from "next/link";
import type { ReactNode } from "react";
import { acceptStaffPaper, agreedToThemOnPaper, askStaffPaperAgain, keepStaffNumbers, showStaffNumbers, staffPaperNotCovered, takeBackPapers, takeOffStaffPaper } from "@/app/my/profile-actions";
import { PAPER_GROUPS, type PaperGroup } from "@/lib/people/paper-list";
import type { StaffAsked, StaffPapersSeen } from "@/lib/people/papers";
import { Agreed, One, SameStaff, State, TwoNumbers } from "./AskedPapers";
import { ActionButton, ActionForm, Submit } from "./forms";
import PaperUpload from "./PaperUpload";
import { Badge, Field, fmtDate } from "./ui";

/* The papers an employer keeps of an employee (employee-profile FR-7 to FR-12), inside their Documents card: for them and for HR. papersOfStaff has decided what each of them gets. */

const DOES = { at: "/api/employee-papers", accept: acceptStaffPaper, again: askStaffPaperAgain, notCovered: staffPaperNotCovered } as const;
export const missingPapers = (p: StaffPapersSeen | null) => (p?.asking ? p.asks.filter((a) => a.missing).map((a) => a.name) : []);

/** On top of the card: the yes, the two numbers, and whose else this PAN is. */
export function PapersTop({ p }: { p: StaffPapersSeen }) {
  if (!p.consent) return p.own || !p.asking ? null : (
    <div className="space-y-3 border-b border-ink-100 px-5 py-4 text-sm text-ink-700">
      <p>They haven’t agreed to send papers yet. They do that on their own page, or sign your words on paper.</p>
      {p.answers && <ActionButton action={agreedToThemOnPaper.bind(null, p.id)} confirm="Have they signed the consent words on paper, and do you keep that paper?">They agreed on paper</ActionButton>}
    </div>
  );
  return (
    <div className="space-y-3 border-b border-ink-100 px-5 py-4 text-sm text-ink-700">
      {p.samePan && p.samePan.applicants.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-ink-900">The PAN they gave is already known for {p.samePan.applicants.map((o, i) => <span key={o.applicationId}>{i > 0 && ", "}<Link href={`/console/mandates/${o.mandateId}/${o.applicationId}`} className="font-semibold text-brand-700 hover:underline">{o.name}</Link></span>)}, in a mandate. Correct whichever is wrong.</p>}
      {p.samePan && <SameStaff of={{ people: p.samePan.staff, hidden: p.samePan.hidden }} />}
      <Agreed said={`${p.own ? "You" : "They"} agreed on ${fmtDate(p.consent.at, false)}${p.consent.onPaper ? ", on paper" : ""}`} text={p.consent.text} />
      {(p.hasPan || p.hasAadhaar || p.adds) && <TwoNumbers id={p.id} open={showStaffNumbers.bind(null, p.id)} keep={p.adds && !p.own ? keepStaffNumbers : undefined} />}
      {p.answers && (
        <details><summary className="w-fit cursor-pointer">They take it back</summary>
          <ActionForm action={takeBackPapers} className="mt-3 max-w-md">
            <input type="hidden" name="id" value={p.id} />
            <Field label="Why" hint="Both numbers and every paper listed here are deleted for good. Your reason stays in the log. If you still need a paper, they are asked to agree again."><input name="why" className="input" maxLength={300} required autoComplete="off" /></Field>
            <div className="mt-3"><Submit className="btn-outline btn-sm" confirm="Delete both numbers and all their papers? This can’t be undone.">Delete their papers</Submit></div>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

/** Each paper asked of them, by its group in the card. */
export function askedOf(p: StaffPapersSeen | null, today: string): Partial<Record<PaperGroup, ReactNode>> {
  if (!p?.consent) return {};
  return Object.fromEntries((Object.keys(PAPER_GROUPS) as PaperGroup[]).flatMap((g) => {
    const asks = p.asks.filter((a) => a.group === g);
    return asks.length ? [[g, <ul key={g} className="divide-y divide-ink-100">{asks.map((a) => <Paper key={a.id} a={a} p={p} today={today} />)}</ul>]] : [];
  }));
}

function Paper({ a, p, today }: { a: StaffAsked; p: StaffPapersSeen; today: string }) {
  const here = a.papers.some((x) => x.state !== "AGAIN"), given = !here && a.elsewhere;
  return (
    <li className="space-y-3 py-4 text-sm last:pb-1">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h4 className="min-w-0 break-words font-semibold text-ink-900">{a.name}</h4>
        {given && !a.expired ? <Badge tone={given.state === "ACCEPTED" ? "green" : "brand"}>{given.from === "joining" ? "Given when joining" : "Given for the mandate"}</Badge> : given ? <Badge tone="red">Expired</Badge> : <State a={a} p={p} today={today} />}
      </div>
      {p.own && <p className="text-ink-600">{a.why}</p>}
      {a.papers.map((x) => (
        <One key={x.id ?? x.state} a={a} x={x} p={p} does={DOES}>
          {p.answers && x.id && (
            <details><summary className="w-fit cursor-pointer text-ink-700">Take off<span className="sr-only"> {a.name}</span></summary>
              <ActionForm action={takeOffStaffPaper} className="mt-3 max-w-md">
                <input type="hidden" name="id" value={x.id} />
                <Field label="Why" hint="For a wrong paper, or someone else’s. It is deleted for good, and your reason stays in the log."><input name="why" className="input" maxLength={300} required autoComplete="off" /></Field>
                <div className="mt-3"><Submit className="btn-outline btn-sm">Take off</Submit></div>
              </ActionForm>
            </details>
          )}
        </One>
      ))}
      {p.adds && a.need !== "OFF" && <PaperUpload to="/api/employee-papers" id={p.id} ask={{ id: a.id, name: a.name }} needed={p.own && a.required && !here && (!given || a.expired)} first={!here && !given} today={today} own={p.own} has={{ pan: p.hasPan, aadhaar: p.hasAadhaar }} />}
    </li>
  );
}
