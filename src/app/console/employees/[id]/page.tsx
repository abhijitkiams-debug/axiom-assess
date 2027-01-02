import { Fragment } from "react";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { Part } from "@/components/ReadOnly";
import { isHiringAdmin, manages, sees } from "@/lib/access";
import { prisma } from "@/lib/db";
import { panelModule } from "@/lib/modules";
import { offerModule, readsFile, readsLetter } from "@/lib/offers/reach";
import { noNewCases } from "@/lib/field/due";
import { papersOfEmployee } from "@/lib/field/papers";
import { findPerson, mayManage, personOn, seen } from "@/lib/people/access";
import { requirePeople } from "@/lib/people/guard";
import { historyOf } from "@/lib/people/record";
import { COLUMN, FIELD_LABEL, FIELDS, isDay, showDay, STATUS_LABEL, toDay, TYPE_LABEL, type Field } from "@/lib/people/fields";
import { ActionButton } from "@/components/forms";
import { filesOf } from "@/lib/offers/joining";
import AboutCard from "@/components/AboutCard";
import AskedPapers from "@/components/AskedPapers";
import { EmployeeParts, EmployeeTop, TimeCard } from "@/components/EmployeePage";
import MyTimeline from "@/components/MyTimeline";
import Opened from "@/components/Opened";
import PrivateDetails from "@/components/PrivateDetails";
import { Badge, Card, peopleTone } from "@/components/ui";
import { undoEntry } from "../../employee-actions";
import { exitsOf } from "@/lib/exit/exits";
import { probationOf } from "@/lib/exit/probation";
import { hadBy, heldBy } from "@/lib/desks/assets";
import { aboutOf } from "@/lib/people/about";
import { documentsOf, missingFor } from "@/lib/people/documents";
import { glanceOf } from "@/lib/people/glance";
import { shareOf } from "@/lib/people/look";
import { papersOfStaff } from "@/lib/people/papers";
import { storyOf } from "@/lib/people/story";
import { ExitsCard, HiringCard, ItemsCard, ProbationCard, SignInCard } from "./Cards";
import Panel, { isPanel } from "./Panel";
import { DocumentsCard, StoryCard } from "./Story";

export const dynamic = "force-dynamic";

const show = (d: Date | null) => showDay(d && toDay(d));

export default async function Employee({ params, searchParams: s }: { params: { id: string }; searchParams: { on?: string; do?: string; entry?: string; file?: string; show?: string; saved?: string; joined?: string } }) {
  const { viewer, user } = await requirePeople("EMPLOYEES", "SEE");
  const now = await findPerson(viewer, params.id);
  if (!now) notFound();
  const { today } = viewer;
  const full = seen(viewer, now) === "full"; // HR who only manages this person sees their work today, like any manager
  const manage = mayManage(viewer, now);
  const own = viewer.selves.includes(now.id);

  const plans = now.id !== viewer.employeeId; // nobody reads ahead on their own record
  const on = isDay(s.on) && s.do !== "promotion" && (plans || s.on <= today) ? s.on : today; // there it is the promotion's day
  const time = { time: sees(user, "TIME"), policies: sees(user, "LETTERS") };
  const [p, { version, periods, knownFrom, candidateId }, history, about, staff, photo, details, glance] = await Promise.all([
    on === today ? now : personOn(now.id, on),
    prisma.employee.findUniqueOrThrow({ where: { id: now.id }, select: { version: true, candidateId: true, knownFrom: true, periods: { orderBy: { joinedOn: "desc" } } } }),
    manage ? historyOf(now.id, today) : [],
    aboutOf(user, now.id), own ? null : papersOfStaff(user, now.id),
    prisma.employeePhoto.count({ where: { employeeId: now.id } }),
    full ? prisma.employeePrivate.count({ where: { employeeId: now.id } }) : 0,
    full && (time.time || time.policies) ? glanceOf(now.id, today, time) : null,
  ]);
  const used = [p, now].flatMap((x) => FIELDS.map((f) => x[COLUMN[f]])).filter((x): x is string => !!x);
  const agencyId = periods.find((x) => x.joinedOn.getTime() === p.joinedOn.getTime())?.employerId;
  const [employer, held, had, items, bosses] = await Promise.all([
    agencyId ? prisma.fieldItem.findUnique({ where: { id: agencyId }, select: { name: true } }).then((x) => x?.name) : null,
    heldBy([now.id]), full ? hadBy([now.id]) : [],
    prisma.orgItem.findMany({ where: { id: { in: used } }, select: { id: true, name: true } }),
    prisma.employee.findMany({ where: { id: { in: [p, now].flatMap((x) => x.managerId ?? []) } }, select: { id: true, name: true } }),
  ]);
  const structure = new Map(items.map((i) => [i.id, i.name])), boss = new Map(bosses.map((b) => [b.id, b.name]));
  const value = (f: Field) => (f === "MANAGER" ? boss.get(p.managerId ?? "") : f === "EMPLOYMENT_TYPE" ? p.employmentType && TYPE_LABEL[p.employmentType] : structure.get(p[COLUMN[f]] ?? ""));
  const latest = periods[0];
  const back = now.status === "left" && latest.joinedOn > now.joinedOn; // already rehired, from a later date
  const gone = now.status === "left" && !back;
  const [exits, probation, papers] = manage ? await Promise.all([exitsOf(now.id), probationOf(now.id), papersOfEmployee(user, now.id)]) : [[], null, []];
  // Each document belongs to the module it came from: what the reader can't open isn't named either.
  const all = manage ? await documentsOf(now.id, "hr", papers) : [];
  const docs = all.filter((d) => (d.kind === "PAPER" ? true : d.href.startsWith("/api/offer-files/") ? readsFile(user, d.kind) : readsLetter(user, d.kind))), theirs = new Set(docs.map((d) => d.href));
  const story = manage ? (await storyOf(now.id, today, "hr", (["PROBATION", "EXITS"] as const).filter((m) => !sees(user, m)))).flatMap((e) => { const open = e.docs.filter((d) => theirs.has(d.href)); return e.about === "letter" && !open.length ? [] : [{ ...e, docs: open }]; }) : [];
  const stopped = await noNewCases(papers.map((x) => x.id), today);
  const exit = exits.find((x) => x.open && x.joinedOn.getTime() === latest.joinedOn.getTime());
  const here = now.status === "active" || now.status === "notice";
  const works = here && !latest.employerId; // an agency's people get their letters from the agency
  const panel = manage && isPanel(s.do) && manages(user, panelModule("employees", s.do)) ? s.do : null;
  const From = panel && ["probation", "letter", "write", "promotion", "add", "off", "about"].includes(panel) ? Opened : Fragment; // opened from a card further down
  const base = `/console/employees/${now.id}`;
  const planned = history.filter((g) => g.state === "planned").reverse();
  // Moved in from another system: before the first thing we were told, we say so rather than guess.
  const unknown = knownFrom && on < toDay(knownFrom) ? "Not known here" : "—";
  const has = held.get(now.id) ?? [], before = had.filter((h) => h.until && !has.some((x) => x.id === h.id && x.since === h.from));
  const letters = manage && sees(user, "LETTERS");

  const tools = (
    <div className="no-print flex flex-wrap gap-2">
      {manage && here && <Link href={`${base}?do=photo`} className="btn-ghost">{photo ? "Change photo" : "Add a photo"}</Link>}
      {manage && <Link href={`${base}?do=details`} className="btn-outline">Edit details</Link>}
      {manage && (exit ? <Link href={`/console/exits/${exit.id}`} className="btn-outline">Open exit</Link> : <Link href={`${base}?do=exit`} className="btn-outline">Start an exit</Link>)}
      {manage && (gone ? <Link href={`${base}?do=rehire`} className="btn-primary">Rehire</Link> : <Link href={`${base}?do=change`} className="btn-primary">Make a change</Link>)}
    </div>
  );
  const work = (
    <>
      {planned.length > 0 && (
        <Card title="Planned" pad={false}>
          <ul className="divide-y divide-ink-100">
            {planned.flatMap((g) => g.lines.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span><span className="font-semibold">{showDay(g.startsOn)}</span> {FIELD_LABEL[l.field]}: {l.from && `${l.from} to `}{l.to ?? "none"}</span>
                <ActionButton action={undoEntry.bind(null, now.id, version, l.id)} confirm="Undo this planned change? It stays on the timeline.">Undo<span className="sr-only"> {FIELD_LABEL[l.field]} on {showDay(g.startsOn)}</span></ActionButton>
              </li>
            )))}
          </ul>
        </Card>
      )}
      <Card title={on === today ? "Work" : `Work on ${showDay(on)}`}>
        <form className="mb-5 flex max-w-md items-end gap-2">
          <label className="min-w-0 flex-1"><span className="label">As of</span><input key={on} type="date" name="on" defaultValue={on} className="input" /></label>
          <button className="btn-outline">Show</button>
          {on !== today && <Link href={base} className="btn-ghost">Today</Link>}
        </form>
        {on !== today && <p className="mb-4 text-sm text-ink-700">Everything else on this page is as it is today.</p>}
        {p.status === "joining" && <p className="mb-4 text-sm text-ink-700">{on === today ? "They have not joined yet." : "They had not joined on this date."} This is what they join with.</p>}
        {p.status === "left" && <p className="mb-4 text-sm text-ink-700">{on === today ? "They have left." : "They will have left by this date."} This is what was true on their last day.{on === today && back && ` They come back on ${show(latest.joinedOn)}.`}</p>}
        <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((f) => <Row key={f} label={FIELD_LABEL[f]}>{value(f) || unknown}</Row>)}
          <Row label="Work email">{now.workEmail ?? "—"}</Row>
          <Row label="Joined">{show(p.joinedOn)}</Row>
          {employer && <Row label="Employed by">{employer}, an agency (off-role)</Row>}
          {manage && p.noticeFrom && <Row label="Notice from">{show(p.noticeFrom)}</Row>}
          {manage && p.lastDay && <Row label="Last day">{show(p.lastDay)}</Row>}
          {manage && p.lastDay && <Row label="Why">{periods.find((x) => x.joinedOn.getTime() === p.joinedOn.getTime())?.reason ?? "—"}</Row>}
          {manage && periods.length > 1 && <Row label="All periods">{periods.map((x) => <div key={x.id}>{x.lastDay ? `${show(x.joinedOn)} to ${show(x.lastDay)}` : `From ${show(x.joinedOn)}`}</div>)}</Row>}
        </dl>
      </Card>
      {/* An agency's people get their probation and letters from the agency. */}
      {manage && sees(user, "PROBATION") && <ProbationCard probation={probation} leaving={!!latest.lastDay || !!exit || !!latest.employerId} today={today} base={base} />}
      {manage && sees(user, "EXITS") && <ExitsCard exits={exits} />}
    </>
  );
  const documents = (
    <>
      {(letters || staff?.asking || !!staff?.asks.length) && (
        <div role="group" aria-label="Documents" data-stay tabIndex={-1} className="min-w-0 focus:outline-none">
          <Part edits={manages(user, "LETTERS")}><DocumentsCard docs={docs} missing={letters ? await missingFor(now, all) : []} works={works} offers={letters && sees(user, offerModule(user)) ? await filesOf(now.id) : []} base={base} staff={staff} today={today} /></Part>
        </div>
      )}
      {papers.map((x) => <AskedPapers key={x.id} p={x} today={today} title="Papers from their mandate" />)}
    </>
  );
  return (
    <>
      <Link href="/console/employees" className="btn-ghost btn-sm -ml-3 mb-3">All employees</Link>
      <EmployeeTop
        p={now} today={today} photo={photo > 0} about={about?.about} manager={boss.get(now.managerId ?? "")}
        line={[now.designationId, now.departmentId, now.locationId].map((x) => structure.get(x ?? "")).filter(Boolean).join(" · ")}
        share={about ? shareOf({ photo: photo > 0, about: about.about, details: details > 0, missing: staff?.asking ? staff.asks.filter((a) => a.missing).length : null }) : undefined}
        under={<><Badge tone={peopleTone(now.status)}>{STATUS_LABEL[now.status]}</Badge>{stopped.size > 0 && <Badge tone="red">No new cases: verification expired</Badge>}</>} tools={tools}
      />
      <div className="my-5 space-y-5 empty:hidden">
        {s.saved && !panel && <Opened><p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p></Opened>}
        {s.joined && !panel && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{now.name} has joined. {isHiringAdmin(user) ? "Next, give them a sign-in below." : "HR gives them a sign-in."} Their appointment letter is on the offer.</p>}
        {own && <p className="text-sm text-ink-500">This is your own record. Someone else has to change it. {now.id === viewer.employeeId && <><Link href="/my" className="font-semibold text-brand-700 hover:underline">My profile</Link> is where you change what is yours.</>}</p>}
        {panel && <From key={`${panel} ${s.entry ?? s.file ?? ""}`}><Part edits><Panel panel={panel} person={now} period={latest} version={version} viewer={viewer} entry={s.entry} on={s.on} file={s.file} base={base} ends={manages(user, "EXITS")} photo={photo > 0} about={about} /></Part></From>}
      </div>
      <EmployeeParts parts={[
        about && { key: "about", title: "About", show: <AboutCard id={now.id} a={{ ...about, fillable: about.fillable && !own }} own={own} edit={about.edits && manage ? `${base}?do=about` : undefined} /> },
        { key: "work", title: "Work", show: work },
        (letters || !!staff?.asking || !!staff?.asks.length || papers.length > 0) && { key: "documents", title: "Documents", show: documents },
        manage && { key: "timeline", title: "Timeline", show: <div role="group" aria-label="Timeline" data-stay tabIndex={-1} className="min-w-0 focus:outline-none"><StoryCard id={now.id} version={version} entries={story} show={s.show} letters={works} base={base} /></div> },
        // On their own record HR reads what anyone reads on theirs: no remarks, and no plans.
        own && { key: "timeline", title: "Timeline", show: <MyTimeline id={now.id} today={today} joinsOn={toDay(latest.joinedOn)} /> },
        glance && { key: "time", title: "Time and leave", show: <TimeCard g={glance} leave={time.time ? `/console/leave/${now.id}` : undefined} attendance={time.time ? `/console/attendance/${now.id}` : undefined} policies={time.policies ? "/console/policies" : undefined} /> },
        has.length + before.length > 0 && { key: "items", title: "Items", show: <ItemsCard held={has} before={before} link={viewer.scope === "all"} /> },
        full && manages(user, "EMPLOYEES") && { key: "private", title: "Private details", show: <Card title="Private details"><PrivateDetails key={version} id={now.id} version={version} canEdit={manage} /></Card> },
        manage && isHiringAdmin(user) && { key: "signin", title: "Sign-in and hiring", show: <><SignInCard person={now} base={base} /><HiringCard person={now} candidateId={candidateId} version={version} /></> },
      ]} />
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-ink-500">{label}</dt><dd className="mt-0.5 break-words font-medium text-ink-900">{children}</dd></div>;
}
