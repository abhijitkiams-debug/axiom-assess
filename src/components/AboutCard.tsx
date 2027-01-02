import { fillAboutFromHiring } from "@/app/my/profile-actions";
import { sectionsOf } from "@/lib/candidates/profile";
import type { aboutOf } from "@/lib/people/about";
import { Body, Out } from "./CandidateProfile";
import { ActionButton } from "./forms";
import Link from "./Link";
import { Card, fmtDate } from "./ui";

/** What someone who works here says about themself (employee-profile FR-4). `edit`: where the form is, for who may change it. */
export default function AboutCard({ id, a, own, edit }: { id: string; a: NonNullable<Awaited<ReturnType<typeof aboutOf>>>; own: boolean; edit?: string }) {
  const sections = sectionsOf({ profile: a.about, pay: null, note: null, answers: [] }), links = a.about.links ?? [], empty = !sections.length && !links.length;
  return (
    <div id="about-card" role="group" aria-label="About" data-stay tabIndex={-1} className="min-w-0 scroll-mt-28 focus:outline-none"><Card title="About" action={edit && <Link href={edit} scroll={false} className="btn-outline btn-sm">{empty ? "Fill in" : "Edit"}<span className="sr-only"> About</span></Link>}>
      {empty ? (
        <div className="space-y-4 text-sm text-ink-700">
          <p>{own ? "Your skills, the jobs you had and where you studied. Only you and HR see it. Nothing is required." : "Nothing here yet. They can fill this in themselves, or you can. Nothing is required."}</p>
          {a.fillable && <ActionButton action={fillAboutFromHiring.bind(null, id)} className="btn-primary">Copy it from when they applied</ActionButton>}
        </div>
      ) : (
        <div className="space-y-7 text-sm">
          {sections.map((s) => <section key={s.key}><h3 className="mb-2 text-ink-500">{s.title}</h3><Body s={s} inner /></section>)}
          {links.length > 0 && <section><h3 className="mb-2 text-ink-500">Links</h3><ul className="space-y-1.5">{links.map((l) => <li key={l}><Out href={l} /></li>)}</ul></section>}
          {a.updated && <p className="text-xs text-ink-500">Last changed {fmtDate(a.updated, false)}</p>}
        </div>
      )}
    </Card></div>
  );
}
