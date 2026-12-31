import Link from "next/link";
import type { Person } from "@/lib/people/access";
import { hiringOf } from "@/lib/people/hiring";
import { REC_LABEL } from "@/lib/interviews";
import { signInsOf } from "@/lib/people/signins";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, cx, Field, fmtDate } from "@/components/ui";
import { CONDITIONS, type Condition, type Had, type Held } from "@/lib/desks/assets";
import { STATES } from "@/lib/desks/line";
import type { exitsOf } from "@/lib/exit/exits";
import type { lettersOf } from "@/lib/exit/letters";
import type { Probation } from "@/lib/exit/probation";
import { EXIT_KINDS, EXIT_STATES, VIEWS } from "@/lib/exit/words";
import { showDay, type Day } from "@/lib/people/fields";
import { releaseLetter, removeLetter } from "../../exit-actions";
import { clearHiredFrom, endSignIn, giveSignIn, saveHiredFrom } from "../../employee-actions";

/* Cards for whoever manages this record. Never shown on anyone's own record, nor to a manager, but for ItemsCard. */

type Letters = Awaited<ReturnType<typeof lettersOf>>;
/** `leaving`: they have a last day or an open exit, so nothing is left to decide. */
export function ProbationCard({ probation: b, letters, leaving, today, base }: { probation: Probation | null; letters: Letters; leaving: boolean; today: Day; base: string }) {
  if (!b && !letters.length && leaving) return null;
  const go = (to: string, label: string) => <Link href={`${base}?do=${to}`} scroll={false} className="btn-outline btn-sm">{label}</Link>;
  const confirmed = b?.decision === "CONFIRMED";
  return (
    <Card title="Probation" action={!leaving && !b?.decision && go("probation", b ? "Decide" : "Set a date")}>
      {!b ? <p className="text-sm text-ink-500">None is recorded.</p> : (
        <div className="space-y-2 break-words text-sm text-ink-700">
          <p>{b.decision ? `${confirmed ? "Confirmed" : "Ended by the company"}${b.decidedOn ? ` on ${fmtDate(b.decidedOn, false)}` : ""}.` : `${b.endsOn < today ? "Ended" : "Ends"} ${showDay(b.endsOn)}.${!leaving && b.endsOn < today ? " Nothing is decided yet." : ""}`}</p>
          {b.reason && <p>“{b.reason}”</p>}
          {!b.decision && b.view && <p>Their manager suggests: {VIEWS[b.view]}.{b.viewNote && ` “${b.viewNote}”`}</p>}
        </div>
      )}
      {letters.length > 0 && <div className="mt-4 border-t border-ink-100 pt-4"><LetterList letters={letters} /></div>}
      {confirmed && <div className="mt-4">{go("letter", "Make a letter")}</div>}
    </Card>
  );
}

function LetterList({ letters }: { letters: Letters }) {
  return (
    <ul className="space-y-3">
      {letters.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <a href={`/api/employee-files/${l.id}`} className="min-w-0 font-semibold text-brand-700 [overflow-wrap:anywhere] hover:underline">{l.name}</a>
          {l.number && <span className="text-ink-500">No. {l.number}</span>}
          <Badge tone={l.releasedAt ? "green" : "gray"}>{l.releasedAt ? "Released" : "Only HR sees it"}</Badge>
          {!l.releasedAt && <>
            <ActionButton action={releaseLetter.bind(null, l.id)} confirm={`Release ${l.name}? They can download it from then on. This can’t be taken back.`}>Release<span className="sr-only"> {l.name}</span></ActionButton>
            <ActionButton action={removeLetter.bind(null, l.id)} confirm={`Remove ${l.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {l.name}</span></ActionButton>
          </>}
        </li>
      ))}
    </ul>
  );
}

/** Letters on request, such as proof of employment. `works`: only someone who works here today can get a new one. */
export function LettersCard({ letters, works, base }: { letters: Letters; works: boolean; base: string }) {
  if (!letters.length && !works) return null;
  return (
    <Card title="Letters" action={works && <Link href={`${base}?do=write`} scroll={false} className="btn-outline btn-sm">Make a letter</Link>}>
      {letters.length ? <LetterList letters={letters} /> : <p className="text-sm text-ink-500">None yet.</p>}
    </Card>
  );
}

export function ExitsCard({ exits }: { exits: Awaited<ReturnType<typeof exitsOf>> }) {
  if (!exits.length) return null;
  return (
    <Card title="Exits" pad={false}>
      <ul className="divide-y divide-ink-100">
        {exits.map((x) => <li key={x.id} className="px-5 py-3 text-sm"><Link href={`/console/exits/${x.id}`} className="font-semibold text-brand-700 hover:underline">{EXIT_KINDS[x.kind]}</Link> <span className="text-ink-500">{EXIT_STATES[x.state]}, started {fmtDate(x.openedOn, false)}</span></li>)}
      </ul>
    </Card>
  );
}

/** What they have now, for everyone who sees this record, and what they had before, for HR with all of it. */
export function ItemsCard({ held, before, link }: { held: Held[]; before: Had[]; link: boolean }) {
  if (!held.length && !before.length) return null;
  const name = (h: Held | Had) => link ? <Link href={`/console/assets/${h.id}`} className="font-semibold hover:underline">{h.kind} {h.tag}</Link> : <span className="font-semibold">{h.kind} {h.tag}</span>;
  return (
    <Card title="Items" pad={false}>
      <ul className="divide-y divide-ink-100">
        {held.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm"><span className="min-w-0 flex-1 basis-40 break-words">{name(h)}<span className="block text-ink-500">From {h.desk}, since {showDay(h.since)}</span></span>{h.state !== "WITH" ? <Badge tone="red">{STATES[h.state]}</Badge> : h.confirm ? <Badge>Not confirmed yet</Badge> : h.step === "DAMAGED" && <Badge tone="amber">Said to be damaged</Badge>}</li>)}
        {held.length === 0 && <li className="px-5 py-3 text-sm text-ink-500">They have nothing now.</li>}
        {before.map((h, i) => <li key={`${h.id} ${i}`} className="break-words px-5 py-3 text-sm text-ink-500">Before: {name(h)}, {showDay(h.from)} to {showDay(h.until!)}{h.condition && `. ${CONDITIONS[h.condition as Condition]}`}</li>)}
      </ul>
    </Card>
  );
}

const ACCOUNT = { SUPER_ADMIN: "Company Admin", HR: "HR", INTERVIEWER: "Interviewer", VIEWER: "Viewer", COLLEGE_ADMIN: "College Admin", RECRUITER: "Recruiter", CANDIDATE: "candidate", EMPLOYEE: "employee" };

export async function SignInCard({ person: p, base }: { person: Person; base: string }) {
  const s = (await signInsOf([p])).get(p.id)!;
  const role = s.role && ACCOUNT[s.role];
  const left = p.status === "left";
  const resettable = s.state === "on" || (s.state === "own" && s.role === "CANDIDATE");
  const gives = left ? null : s.state === "none" ? "Give a sign-in" : s.state === "off" ? "Switch on again" : resettable ? "New password" : s.state === "account" ? `Link this ${role} account` : null;
  const said = left ? (p.userId ? "They have left, so they can’t sign in." : "They have left.") : {
    none: `They can’t sign in yet. They would use ${s.email}.`,
    on: `They sign in with ${s.email}. ${s.lastLoginAt ? `Last seen ${fmtDate(s.lastLoginAt)}.` : "They have not signed in yet."}`,
    off: `Stopped. They used ${s.email}.`,
    own: `They sign in with their ${role} account, ${s.email}.`,
    account: `${s.email} already belongs to a ${role} account. If it is theirs, link it.${s.role === "CANDIDATE" ? " They get a new password and keep their test results." : " They keep their password."} If not, give them another work email.`,
    taken: `Another employee signs in with ${s.email}. Correct one of the two records.`,
    noEmail: "They need a work email first. It is what they sign in with.",
    left: "",
  }[s.state];
  return (
    <Card title="Sign-in" action={!left && (s.state === "on" || s.state === "own") && <ActionButton action={endSignIn.bind(null, p.id)} confirm={s.state === "own" ? "Unlink this account? They keep the account, but no longer see their employee record." : "Stop their sign-in? They are signed out at once."}>{s.state === "own" ? "Unlink" : "Stop"}</ActionButton>}>
      <p className="break-words text-sm text-ink-700">{said}</p>
      {!left && s.state === "noEmail" && <Link href={`${base}?do=details`} className="btn-outline btn-sm mt-4">Add a work email</Link>}
      {/* One form in every state, so a new password stays on screen while the card around it changes, until the sign-in it opens is gone. */}
      <ActionForm action={giveSignIn} className={cx("mt-4", s.state !== "on" && s.state !== "own" && "[&_[role=status]]:hidden")}>
        <input type="hidden" name="id" value={p.id} />
        {!left && s.state === "account" && <input type="hidden" name="link" value={s.holderId} />}
        {!left && resettable && <input type="hidden" name="again" value="1" />}
        {gives && <Submit className="btn-outline" pending="One moment…" confirm={resettable || (s.state === "account" && s.role === "CANDIDATE") ? "Give them a new password? The old one stops working and they are signed out at once, even in the middle of a test." : undefined}>{gives}</Submit>}
      </ActionForm>
    </Card>
  );
}

export async function HiringCard({ person: p, candidateId, version }: { person: Person; candidateId: string | null; version: number }) {
  const h = candidateId ? await hiringOf(candidateId) : null;
  if (!h) {
    return (
      <Card title="Hiring">
        <ActionForm action={saveHiredFrom}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="version" value={version} />
          <Field label="Hired from candidate" hint="Shows their test results and interview scorecards here, for HR only."><input name="who" className="input" maxLength={200} placeholder="Login ID or email" autoComplete="off" required /></Field>
          <div className="mt-3"><Submit className="btn-outline">Link candidate</Submit></div>
        </ActionForm>
      </Card>
    );
  }
  return (
    <Card title="Hiring" action={h.id !== p.userId && <ActionButton action={clearHiredFrom.bind(null, p.id, version)} confirm="Unlink this candidate? Their results stay with the candidate.">Unlink</ActionButton>}>
      <p className="text-sm text-ink-700">Hired from <Link href={`/console/candidates/${h.id}`} className="font-semibold text-brand-600 hover:underline">{h.name}</Link>{h.loginId && `, ${h.loginId}`}. Only HR sees this.</p>
      {h.attempts.length + h.interviews.length === 0 && <p className="mt-3 text-sm text-ink-500">No finished tests or interviews.</p>}
      <ul className="mt-3 divide-y divide-ink-100 text-sm">
        {h.jobs.map((j) => (
          <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <Link href={`/console/openings/${j.openingId}/${j.id}`} className="min-w-0 break-words font-medium hover:underline">Applied for {j.title}</Link>
            <span className="text-ink-500">{j.source} · {fmtDate(j.on, false)}</span>
          </li>
        ))}
        {h.attempts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <Link href={`/console/attempts/${a.id}`} className="min-w-0 break-words font-medium hover:underline">{a.title}</Link>
            <span className="text-ink-500">{[a.iq !== null && `IQ ${a.iq}`, a.score !== null && `Score ${Math.round(a.score * 10) / 10}`, fmtDate(a.on, false)].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
        {h.interviews.map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
            <Link href={`/console/interviews/${i.id}`} className="min-w-0 break-words font-medium hover:underline">{i.round}, {i.drive}</Link>
            <span className="text-ink-500">{[REC_LABEL[i.recommendation], i.rating !== null && `${i.rating} / 5`, fmtDate(i.on, false)].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
