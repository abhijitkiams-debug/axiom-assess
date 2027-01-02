import type { ReactNode } from "react";
import { filled, sectionsOf, type Person, type Section } from "@/lib/candidates/profile";
import { KIND_LABEL } from "@/lib/candidates/form";
import Face from "./Face";
import ReadMore from "./ReadMore";
import { Badge, cx, fmtDate } from "./ui";

const LINK = "rounded font-semibold text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400";
const DRAWN = {
  place: "M10 17s5.5-4.6 5.5-9a5.5 5.5 0 0 0-11 0c0 4.4 5.5 9 5.5 9Zm0-7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  work: "M3 7h14v9H3zM7.5 7V4.5h5V7M3 11h14",
  wait: "M4 5h12v11H4zM4 8.5h12M7.5 3.5v3M12.5 3.5v3",
  phone: "M5 3.5h2.5l1.2 3.3L7 8.2a9 9 0 0 0 4.8 4.8l1.4-1.7 3.3 1.2V15A1.5 1.5 0 0 1 15 16.5 11.5 11.5 0 0 1 3.5 5 1.5 1.5 0 0 1 5 3.5Z",
  mail: "M3 5h14v10H3zM3 6l7 5 7-5",
  link: "M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2L10 5.8M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2L10 14.2",
  number: "M3 4.5h14v11H3zM6 8.5h4M6 11.5h8",
  person: "M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 16.5a6 6 0 0 1 12 0",
};
/** What stands beside a drawing in the top card. The word is read out. */
export type Fact = [drawn: keyof typeof DRAWN, word: string, value: ReactNode];
const Icon = ({ d }: { d: keyof typeof DRAWN }) => <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 fill-none stroke-ink-400 stroke-[1.5]" strokeLinecap="round" strokeLinejoin="round"><path d={DRAWN[d]} /></svg>;
export const Out = ({ href }: { href: string }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={cx(LINK, "break-all")}>{href.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>;

/** Their photo or initials, in a ring that fills as the profile does. `id`: whose photo, for someone who works here. No `share`, no ring: how full it is isn't this reader's to know. */
function Ring({ name, share, id, photo = false }: { name: string; share?: number; id?: string; photo?: boolean }) {
  const round = 2 * Math.PI * 54;
  if (share === undefined) return <div className="h-24 w-24 shrink-0"><Face id={id ?? ""} name={name} photo={photo} large /></div>;
  return (
    <div className="relative h-28 w-28 shrink-0">
      <svg aria-hidden viewBox="0 0 112 112" className="absolute inset-0 -rotate-90 fill-none stroke-[3]"><circle cx="56" cy="56" r="54" className="stroke-ink-100" /><circle cx="56" cy="56" r="54" className="stroke-brand-600" strokeLinecap="round" strokeDasharray={`${(round * share) / 100} ${round}`} /></svg>
      <div className="absolute inset-2"><Face id={id ?? ""} name={name} photo={photo} large /></div>
      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-ink-100 bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-700"><span className="sr-only">Profile filled in: </span>{share}%</span>
    </div>
  );
}

/** `inner`: under a heading of its own in a card, so an entry's name is one level further down. */
export function Body({ s, inner }: { s: Section; inner?: boolean }) {
  const Title = inner ? "h4" : "h3";
  if ("text" in s) return <ReadMore text={s.text} of={s.title} />;
  if ("chips" in s) return <Chips of={s.chips} />;
  if ("facts" in s) return <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{s.facts.map(([k, v], i) => <div key={i} className="min-w-0"><dt className="break-words text-ink-500">{k}</dt><dd className="mt-0.5 whitespace-pre-line break-words font-medium text-ink-900">{v}</dd></div>)}</dl>;
  if ("rows" in s) return (
    <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>{s.head.map((h) => <th key={h} scope="col" className="pb-2 pr-4 font-medium text-ink-500">{h}</th>)}</tr></thead>
      <tbody>{s.rows.map((r, i) => <tr key={i} className="border-t border-ink-100">{r.map((c, j) => <td key={j} className={cx("py-2 pr-4", j === 0 ? "font-medium text-ink-900" : "text-ink-700")}>{c || "–"}</td>)}</tr>)}</tbody></table></div>
  );
  return (
    <ul className="space-y-6">{s.entries.map((e, i) => (
      <li key={i} className="break-inside-avoid">
        <Title className="break-words font-semibold text-ink-900">{e.title}</Title>
        {e.sub && <p className="break-words text-ink-700">{e.sub}</p>}
        {e.when && <p className="mt-0.5 text-ink-500">{e.when}</p>}
        {e.link && <p className="mt-1"><Out href={e.link} /></p>}
        {e.about && <div className="mt-2"><ReadMore text={e.about} of={e.title} /></div>}
        {e.chips.length > 0 && <div className="mt-2"><Chips of={e.chips} /></div>}
      </li>
    ))}</ul>
  );
}
const Chips = ({ of }: { of: string[] }) => <ul className="flex flex-wrap gap-2">{of.map((c) => <li key={c} className="max-w-full break-words rounded-full border border-ink-200 px-3 py-1 text-ink-700">{c}</li>)}</ul>;

/** The top of a person's page: who they are at a glance, and what may be done. */
export function TopCard({ as: Name = "h1", name, line, under, tools, facts, updated, share, id, photo }: { as?: "h1" | "h2"; name: string; line?: string; under?: ReactNode; tools?: ReactNode; facts: Fact[]; updated?: Date | null; share?: number; id?: string; photo?: boolean }) {
  return (
    <section aria-label="At a glance" className="card flex flex-col gap-6 p-5 text-sm sm:flex-row sm:p-6">
      <Ring name={name} share={share} id={id} photo={photo} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Name className="break-words text-2xl font-semibold tracking-tight text-ink-900">{name}</Name>
            {line && <p className="mt-0.5 break-words text-base text-ink-700">{line}</p>}
            {under && <div className="mt-2 flex flex-wrap items-center gap-2 text-ink-500">{under}</div>}
          </div>
          {tools}
        </div>
        <dl className="mt-4 grid gap-x-8 gap-y-3 border-t border-ink-100 pt-4 sm:grid-cols-2">
          {facts.filter(([, , v]) => v).map(([d, label, v], i) => <div key={i} className="flex min-w-0 gap-2"><Icon d={d} /><dt className="sr-only">{label}</dt><dd className="min-w-0 break-words text-ink-900">{v}</dd></div>)}
        </dl>
        {updated && <p className="mt-4 text-xs text-ink-500">Last updated {fmtDate(updated, false)}</p>}
      </div>
    </section>
  );
}

/* Whole names, for Tailwind to find. `from`: how wide the screen is when the links stand at the left. */
const BESIDE = { xl: ["xl:sticky xl:top-20 xl:flex-col", "xl:whitespace-normal"], "2xl": ["2xl:sticky 2xl:top-6 2xl:flex-col", "2xl:whitespace-normal"] } as const;
/** To each part of a long page, by its key. */
export function QuickLinks({ links, from }: { links: { key: string; title: string }[]; from?: keyof typeof BESIDE }) {
  return (
    <nav aria-label="Quick links" className={cx("no-print card flex gap-1 overflow-x-auto p-2 text-sm", from && BESIDE[from][0])}>
      {links.map((s) => <a key={s.key} href={`#p-${s.key}`} className={cx(s.key === "actions" && "xl:hidden", "whitespace-nowrap rounded-lg px-3 py-1.5 font-medium text-ink-600 transition hover:bg-ink-50 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400", BESIDE[from ?? "2xl"][1])}>{s.title}</a>)}
    </nav>
  );
}

/**
 * The one look of a person who wants a job (apply-page FR-16, FR-17). `tools`: what may be done, in the top card. `side`: the page's other cards, at the right
 * where there is room, else after the profile, a link away. `main`: what follows the sections. `edit`: for them, before they send, by the section's key.
 */
export default function CandidateProfile({ p, under, tools, edit, empty, main, side }: { p: Person; under?: ReactNode; tools?: ReactNode; edit?: (key: string) => void; empty?: string; main?: ReactNode; side?: ReactNode }) {
  const sections = sectionsOf(p);
  const pencil = (key: string, title: string) => edit && <button type="button" className={cx(LINK, "no-print text-sm")} onClick={() => edit(key)}>Edit<span className="sr-only"> {title}</span></button>;
  const facts: Fact[] = [["place", "City", p.city], ["work", "Experience", p.years], ["wait", "Notice period", p.notice], ["phone", "Phone", p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={LINK}>{p.phone}</a>], ["mail", "Email", p.email && <a href={`mailto:${p.email}`} className={cx(LINK, "break-all")}>{p.email}</a>],
    ...p.links.map((l): Fact => ["link", "Link", <Out key={l} href={l} />])];
  const links = [...(p.resume ? [{ key: "resume", title: "Resume" }] : []), ...sections];
  return (
    <div className="space-y-5 text-sm">
      <TopCard as={edit ? "h2" : "h1"} name={p.name} share={filled(p)} line={[p.title, p.company && `at ${p.company}`].filter(Boolean).join(" ")} facts={facts} updated={p.updated}
        under={(p.kind || under) && <>{p.kind && <Badge tone="brand">{KIND_LABEL[p.kind]}</Badge>}{under}</>}
        tools={tools ? <div className="no-print flex flex-wrap gap-2">{tools}</div> : pencil("city", "your details")} />
      <div className={cx("grid grid-cols-1 items-start gap-5", !!side && "xl:grid-cols-[minmax(0,1fr)_340px]")}>
        <div className={cx("grid min-w-0 grid-cols-1 items-start gap-5", !!side && links.length > 1 && "2xl:grid-cols-[170px_minmax(0,1fr)]")}>
          {links.length > 1 && <QuickLinks links={[...(side ? [{ key: "actions", title: "Actions" }] : []), ...links]} from={side ? "2xl" : undefined} />}
          <div className="min-w-0 space-y-5">
            {p.resume && <Part id="resume" title="Resume" edit={pencil("file", "resume")}><p className="break-words font-medium text-ink-900">{p.resume.name}{p.resume.size !== undefined && <span className="font-normal text-ink-500"> · {p.resume.size < 1024 * 1024 ? `${Math.max(1, Math.round(p.resume.size / 1024))} KB` : `${(p.resume.size / 1024 / 1024).toFixed(1)} MB`}</span>}{p.resume.href && <a href={p.resume.href} download className={cx(LINK, "no-print ml-3")}>Download<span className="sr-only"> resume</span></a>}</p></Part>}
            {sections.map((s) => <Part key={s.key} id={s.key} title={s.title} edit={pencil(s.key, s.title)}><Body s={s} /></Part>)}
            {empty && !sections.length && <Part id="empty" title="Profile"><p className="text-ink-500">{empty}</p></Part>}
            {main}
          </div>
        </div>
        {side && <div id="p-actions" className="min-w-0 scroll-mt-6 space-y-5">{side}</div>}
      </div>
    </div>
  );
}
function Part({ id, title, edit, children }: { id: string; title: string; edit?: ReactNode; children: ReactNode }) {
  return (
    <section id={`p-${id}`} aria-labelledby={`p-${id}-name`} className="card scroll-mt-4 p-5 sm:p-6">
      <div className="mb-3 flex items-baseline justify-between gap-3"><h2 id={`p-${id}-name`} className="text-base font-semibold text-ink-900">{title}</h2>{edit}</div>
      {children}
    </section>
  );
}
