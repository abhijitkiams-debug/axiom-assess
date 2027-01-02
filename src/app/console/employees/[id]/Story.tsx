import Documents from "@/components/Documents";
import Link from "@/components/Link";
import { ActionButton } from "@/components/forms";
import { Part } from "@/components/ReadOnly";
import { askedOf, missingPapers, PapersTop } from "@/components/StaffPapers";
import Timeline from "@/components/Timeline";
import { Badge, Card, cx } from "@/components/ui";
import type { Papers } from "@/lib/offers/joining";
import type { HrDocument } from "@/lib/people/documents";
import { showDay, type Day } from "@/lib/people/fields";
import type { StaffPapersSeen } from "@/lib/people/papers";
import type { HrEntry } from "@/lib/people/story";
import { setPromotion } from "../../employee-actions";
import { releaseLetter, removeLetter } from "../../exit-actions";

/* What happened to someone and their documents, for whoever manages their record. */

const SHOW = { all: "Everything", work: "Work", letters: "Letters" };
const LINK = "font-semibold text-brand-700 hover:underline";

/** `letters`: a letter can be made for them today. */
export function StoryCard({ id, version, entries, show, letters, base }: { id: string; version: number; entries: HrEntry[]; show?: string; letters: boolean; base: string }) {
  const now = show === "work" || show === "letters" ? show : "all";
  const shown = entries.filter((e) => now === "all" || (now === "work" ? e.about === "work" : e.docs.length > 0));
  return (
    <Card title="Timeline" action={
      <nav aria-label="What the timeline shows" className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm">
        {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((k) => <Link key={k} href={k === "all" ? base : `${base}?show=${k}`} scroll={false} aria-current={k === now ? "true" : undefined} className={k === now ? "font-semibold text-ink-900" : "text-brand-700 hover:underline"}>{SHOW[k]}</Link>)}
      </nav>
    }>
      {shown.length === 0 && <p className="text-sm text-ink-500">{entries.length ? "No letters yet." : "Nothing is recorded yet."}</p>}
      <Timeline entries={shown} more={(e) => {
        const on = <span className="sr-only">, {e.title} on {showDay(e.day)}</span>;
        const correct = (c: HrEntry["changes"][number], label: string) => <Link key={c.id} href={`${base}?do=correct&entry=${c.id}`} className={LINK}>{label}{on}</Link>;
        if (!e.changes.length) return null;
        return (
          <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-2">
            {e.promotion && letters && e.docs.length === 0 && <Link href={`${base}?do=promotion&on=${e.day}`} scroll={false} className={LINK}>Make the letter{on}</Link>}
            {e.changes.length === 1 ? correct(e.changes[0], "Correct") : (
              <details><summary className={cx(LINK, "cursor-pointer")}>Correct{on}</summary><div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{e.changes.map((c) => correct(c, c.label))}</div></details>
            )}
            {e.promotion !== null && <ActionButton className={LINK} action={setPromotion.bind(null, id, version, e.day, !e.promotion)} confirm={e.promotion ? "Not a promotion? It stays as an ordinary change, and they no longer see it as a promotion." : "Call this a promotion? They see it as one on their timeline, from the day it starts."}>{e.promotion ? "Not a promotion" : "This was a promotion"}{on}</ActionButton>}
          </div>
        );
      }} />
    </Card>
  );
}

/** `works`: only someone who works here today can get a new letter. `offers`: where their joining papers come from. `staff`: the papers asked of every employee, which are Personal papers and not Letters. */
export function DocumentsCard({ docs, missing, works, offers, base, staff, today }: { docs: HrDocument[]; missing: string[]; works: boolean; offers: Papers[]; base: string; staff: StaffPapersSeen | null; today: Day }) {
  const owed = [...missing, ...missingPapers(staff)], asked = askedOf(staff, today);
  return (
    <Card title="Documents" pad={false} action={
      <span className="flex flex-wrap justify-end gap-2">
        {works && <Link href={`${base}?do=write`} scroll={false} className="btn-outline btn-sm">Make a letter</Link>}
        <Link href={`${base}?do=add`} scroll={false} className="btn-outline btn-sm">Add a document</Link>
      </span>
    }>
      {owed.length > 0 && <p className="border-b border-ink-100 px-5 py-4 text-sm text-ink-700">Not here yet: {owed.join("; ")}.</p>}
      {staff && <Part edits={staff.adds || staff.answers}><PapersTop p={staff} /></Part>}
      {docs.length === 0 && !Object.keys(asked).length && <p className="px-5 py-4 text-sm text-ink-500">None yet.</p>}
      <Documents docs={docs} asked={Object.fromEntries(Object.entries(asked).map(([g, x]) => [g, <Part key={g} edits={!!staff && (staff.adds || staff.answers)}>{x}</Part>]))} more={(d) => (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Badge tone={d.seen ? "green" : "gray"}>{d.seen ? "They see it" : "Only HR sees it"}</Badge>
          {d.can.includes("release") && <ActionButton action={releaseLetter.bind(null, d.id)} confirm={`Release ${d.name}? They can download it from then on.${d.can.includes("takeOff") ? "" : " This can’t be taken back."}`}>Release<span className="sr-only"> {d.name}</span></ActionButton>}
          {d.can.includes("remove") && <ActionButton action={removeLetter.bind(null, d.id)} confirm={`Remove ${d.name}?`} className="btn-ghost btn-sm">Remove<span className="sr-only"> {d.name}</span></ActionButton>}
          {d.can.includes("takeOff") && <Link href={`${base}?do=off&file=${d.id}`} scroll={false} className="btn-ghost btn-sm">Take off<span className="sr-only"> {d.name}</span></Link>}
        </span>
      )} />
      {offers.length > 0 && <p className="border-t border-ink-100 px-5 py-4 text-sm text-ink-500">{offers.map((o) => <span key={o.offerId} className="block break-words">{o.title}, joined {showDay(o.joinOn)}. <Link href={`/console/offers/${o.offerId}`} className={LINK}>Open offer</Link></span>)}</p>}
    </Card>
  );
}
