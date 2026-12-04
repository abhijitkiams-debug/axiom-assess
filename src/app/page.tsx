import Link from "next/link";
import { Logo } from "@/components/Logo";
import TryIt from "@/components/TryIt";
import PilotForm from "@/components/PilotForm";

// Landing page (specs/features/landing-pilot). Every claim here is true of the product today.
const AUDIENCES = [
  { who: "Companies", line: "Hire on how people think, not how their résumé reads.", more: "Shortlist a whole campus drive in a day, ranked and ready to export." },
  { who: "Colleges", line: "Place students with proof.", more: "Rank every batch and branch, and give recruiters results they can verify." },
  { who: "Schools", line: "See each student’s strengths early.", more: "Eight areas of reasoning, with a clear result for every student." },
];

const TRUST = [
  { t: "Different for everyone", d: "Each person gets their own questions in their own order, drawn from 3,000. No one can copy a neighbour." },
  { t: "Watched fairly", d: "Camera, microphone and tab checks flag what looks wrong. A person reviews every flag before any decision." },
  { t: "Results that hold up", d: "Scores weigh how hard each question was. Ranks, exports, and certificates anyone can verify online." },
];

const STEPS = ["Tell us who’s taking it.", "We set up your test and send everyone a login.", "You see results and rankings the moment they finish."];

export default function Landing() {
  return (
    <main className="overflow-hidden">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2">
          <a href="#who" className="btn-ghost hidden md:inline-flex">Who it’s for</a>
          <a href="#fair" className="btn-ghost hidden md:inline-flex">Why it’s fair</a>
          <Link href="/login" className="btn-ghost">Sign in</Link>
          <a href="#pilot" className="btn-dark btn-sm sm:rounded-xl sm:px-4 sm:py-2.5 sm:text-sm">Run a free pilot</a>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-6 lg:min-h-[calc(100vh-84px)] lg:grid-cols-[1.05fr_1fr] lg:pb-16">
        <div>
          <div className="kicker mb-5">Reasoning tests for hiring and admissions</div>
          <h1 className="font-display text-5xl font-semibold leading-[1.04] tracking-tight text-ink-900 md:text-7xl">
            See how people <em className="font-medium text-brand-600">think</em>.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-500">
            Fair, proctored reasoning tests for companies, colleges and schools. Everyone gets different questions. A person checks every flag. Results the moment they finish.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href="#pilot" className="btn-primary px-6 py-3.5 text-base">Run a free pilot</a>
            <a href="#try" className="btn-outline px-6 py-3.5 text-base">Try 3 questions</a>
          </div>
          <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-ink-200 pt-8">
            {[["3,000", "in the question bank"], ["8", "areas of reasoning"], ["Every", "flag seen by a person"]].map(([v, l]) => (
              <div key={l}>
                <dt className="sr-only">{l}</dt>
                <dd className="font-display text-3xl font-semibold text-ink-900">{v}</dd>
                <dd className="mt-1 text-xs uppercase tracking-wider text-ink-500" aria-hidden="true">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div id="try" className="relative scroll-mt-6">
          <div className="absolute -inset-10 -z-10 rounded-full bg-brand-200/40 blur-3xl" />
          <TryIt />
        </div>
      </section>

      <section id="who" className="border-t border-ink-100 bg-white py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="kicker">Who it’s for</div>
          <h2 className="mt-3 max-w-2xl font-display text-4xl font-semibold tracking-tight">One test. Three ways to choose well.</h2>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {AUDIENCES.map((a) => (
              <div key={a.who} className="card p-7 transition hover:-translate-y-0.5 hover:shadow-lift">
                <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">{a.who}</div>
                <h3 className="mt-3 font-display text-2xl font-semibold leading-snug">{a.line}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-500">{a.more}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="fair" className="bg-ink-900 py-24 text-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="kicker !text-brand-300">Why it’s fair</div>
          <h2 className="mt-3 max-w-2xl font-display text-4xl font-semibold tracking-tight">Fair to every candidate. Clear to every decision-maker.</h2>
          <div className="mt-14 grid gap-px overflow-hidden rounded-2xl bg-ink-700/60 md:grid-cols-3">
            {TRUST.map((f) => (
              <div key={f.t} className="bg-ink-900 p-8">
                <h3 className="text-lg font-semibold">{f.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-300">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pilot" className="mx-auto grid max-w-6xl scroll-mt-6 gap-12 px-6 py-24 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <div className="kicker">Free pilot</div>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight">Run a free pilot with your own people.</h2>
          <p className="mt-4 max-w-md text-ink-500">Ask in under a minute. We do the setup.</p>
          <ol className="mt-10 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 font-display text-lg font-semibold text-brand-700">{i + 1}</span>
                <span className="pt-1.5 text-ink-800">{s}</span>
              </li>
            ))}
          </ol>
        </div>
        <PilotForm />
      </section>

      <footer className="border-t border-ink-200">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-8 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Axiom Assess · Scores reflect one sitting. They are not a medical diagnosis.</span>
          <Link href="/login" className="hover:text-ink-800">Sign in</Link>
        </div>
      </footer>
    </main>
  );
}
