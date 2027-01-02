/**
 * Everything that happened to a person here, newest first (employee-timeline, DESIGN section 4). Read from what is recorded, never written down.
 * The person's version has no place for a remark, a recorder or a plan, so a page can't show one by mistake (D4, BR-3 to BR-5). Who may ask for which is decided before, by the page.
 */
import { prisma } from "../db";
import { EXIT_KINDS, isOneOf } from "../exit/words";
import { filesOf } from "../offers/joining";
import { companyZone } from "./access";
import { lettersFor, type Doc } from "./documents";
import { FIELD_LABEL, PROMOTABLE, showDay, toDay, todayIn, type Day, type Field } from "./fields";
import { historyOf, type Group, type Line } from "./record";

export type OwnEntry = { day: Day; title: string; lines: string[]; docs: Doc[] };
/** `notes`: why, and by whom. `changes`: what can be corrected. `about`: "letter" when it is nothing but one. `promotion`: null when it can't be one. */
export type HrEntry = OwnEntry & { about: "work" | "letter"; notes: string[]; state: Group["state"]; changes: { id: string; label: string }[]; promotion: boolean | null };

/** What comes first of several on one day. */
const RANK = { offer: 0, appointment: 1, joined: 2, probation: 3, promotion: 4, change: 5, letter: 6, notice: 7, last: 8 };
type Entry = HrEntry & { rank: number; own: boolean };
type Part = "PROBATION" | "EXITS";
const ORDER: Field[] = ["DESIGNATION", "LOCATION", "MANAGER", "GRADE", "DEPARTMENT", "LEGAL_ENTITY", "EMPLOYMENT_TYPE", "COST_CENTRE"];

const nowIs = ({ field, to }: Line) => (field === "LOCATION" && to ? `Moved to ${to}` : field === "MANAGER" ? (to ? `New manager: ${to}` : "No manager") : `${FIELD_LABEL[field]}: ${to ?? "none"}`);
const inOrder = (groups: Group[]) => groups.flatMap((g) => g.lines).sort((a, b) => ORDER.indexOf(a.field) - ORDER.indexOf(b.field));
const said = (reason: string | null | undefined, by: string | undefined) => (reason ? `${reason}${by ? `, by ${by}` : ""}` : by ? `By ${by}` : null);

export function storyOf(employeeId: string, today: Day, version: "own"): Promise<OwnEntry[]>;
/** `shut`: the modules the reader doesn't have. What those decided goes, and why goes from what stays. */
export function storyOf(employeeId: string, today: Day, version: "hr", shut?: readonly Part[]): Promise<HrEntry[]>;
export async function storyOf(employeeId: string, today: Day, version: "own" | "hr", shut: readonly Part[] = []): Promise<OwnEntry[] | HrEntry[]> {
  const zone = await companyZone(), dayOf = (at: Date) => todayIn(zone, at);
  const [history, { knownFrom, periods }, logs, offers, filed] = await Promise.all([
    historyOf(employeeId, today),
    prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { knownFrom: true, periods: { orderBy: { joinedOn: "asc" }, include: { probation: true, exits: { orderBy: { createdAt: "asc" } } } } } }),
    prisma.auditLog.findMany({ where: { action: "employee.probation", entityId: employeeId, meta: { path: ["did"], equals: "extended" } }, orderBy: { createdAt: "desc" }, select: { createdAt: true, actorId: true, meta: true } }),
    filesOf(employeeId),
    lettersFor(employeeId, version, zone),
  ]);
  const ids = [...logs.map((l) => l.actorId), ...periods.flatMap((p) => [p.probation?.decidedById, ...p.exits.flatMap((x) => [x.createdById, x.endedById])])].filter((x): x is string => !!x);
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const by = (id: string | null) => (id ? names.get(id) ?? "someone no longer here" : undefined);

  const all: Entry[] = [];
  const add = (kind: keyof typeof RANK, day: Day, title: string, x: Partial<Omit<HrEntry, "notes">> & { own?: boolean; notes?: (string | null)[] } = {}) => {
    const entry: Entry = { lines: [], docs: [], about: "work", state: day > today ? "planned" : "past", changes: [], promotion: null, own: true, ...x, day, title, rank: RANK[kind], notes: [...new Set(x.notes ?? [])].filter((n): n is string => !!n) };
    if ((kind === "notice" && shut.includes("EXITS")) || (kind === "probation" && shut.includes("PROBATION"))) return entry;
    if (kind === "last" && shut.includes("EXITS")) entry.notes = [];
    all.push(entry);
    return entry;
  };
  // A letter goes beside what it is about. What finds no place stands by itself at the end. A draft is nothing that happened.
  let letters = filed.filter((f) => f.added || f.releasedOn);
  const take = (which: (f: (typeof letters)[number]) => boolean): Doc[] => {
    const found = letters.filter(which);
    letters = letters.filter((f) => !found.includes(f));
    return found.map(({ name, href }) => ({ name, href }));
  };
  const about = (groups: Group[]) => ({ notes: groups.map((g) => said(g.reason, g.by)), changes: inOrder(groups).map((l) => ({ id: l.id, label: FIELD_LABEL[l.field] })) });

  for (const o of offers) {
    const signed = (name: string, ...kinds: string[]) => kinds.flatMap((k) => o.files.filter((f) => f.kind === k)).slice(0, 1).map((f) => ({ name, href: `/api/offer-files/${f.id}` }));
    if (o.acceptedAt) add("offer", dayOf(o.acceptedAt), "Offer accepted", { docs: signed("Offer letter", "SIGNED", "LETTER") });
    if (o.signedAt) add("appointment", dayOf(o.signedAt), "Appointment letter signed", { docs: signed("Appointment letter", "APPOINTMENT_SIGNED", "APPOINTMENT") });
  }

  // What someone joins or is brought in with is where they start, not a change.
  let current = history.filter((g) => g.state === "past" || g.state === "planned");
  const startAt = (day: Day) => {
    const here = current.filter((g) => g.startsOn === day);
    current = current.filter((g) => g.startsOn !== day);
    return here;
  };
  const jobs = current.flatMap((g) => g.lines.filter((l) => l.field === "DESIGNATION").map((l) => ({ day: g.startsOn, to: l.to })));
  const known = knownFrom && toDay(knownFrom), cameLater = !!known && !!periods[0] && known > toDay(periods[0].joinedOn);
  const unknown = "Before that: not known here";
  periods.forEach((p, i) => {
    const day = toDay(p.joinedOn), until = periods[i + 1] && toDay(periods[i + 1].joinedOn), groups = startAt(day), job = jobs.find((j) => j.day <= day)?.to;
    const { notes, changes } = about(groups);
    const joined = add("joined", day, `${i ? "Joined again" : "Joined"}${job ? ` as ${job}` : ""}`, {
      lines: inOrder(groups).filter((l) => l.to && l.field !== "DESIGNATION").map((l) => `${FIELD_LABEL[l.field]}: ${l.to}`), changes, notes: [...notes, cameLater && known === day ? unknown : null],
    });
    const b = p.probation;
    if (b) {
      // Each extension is only in the log. Followed back from today's date, they also give the first one.
      let ends = toDay(b.endsOn);
      for (const l of logs) {
        const m = l.meta as { from?: Day; to?: Day; why?: string };
        if (m.to !== ends || !m.from) continue;
        add("probation", dayOf(l.createdAt), `Probation extended to ${showDay(ends)}`, { notes: [said(m.why, by(l.actorId))] });
        ends = m.from;
      }
      if (!shut.includes("PROBATION")) joined.lines.push(`Probation until ${showDay(ends)}`);
      if (b.decidedAt && b.decision === "CONFIRMED") add("probation", dayOf(b.decidedAt), "Probation confirmed", { notes: [said(b.reason, by(b.decidedById))], docs: take((f) => f.kind === "CONFIRMATION" && f.day >= day && (!until || f.day < until)) });
      if (b.decidedAt && b.decision === "ENDED") add("probation", dayOf(b.decidedAt), "Probation ended, they are leaving", { own: false, notes: [said(b.reason, by(b.decidedById))] });
    }
    for (const x of p.exits) {
      if (x.kind === "RESIGNED") add("notice", dayOf(x.createdAt), "Resigned", { own: false, notes: [said(null, by(x.createdById))] });
      if (x.endedAt && (x.state === "WITHDRAWN" || x.state === "CANCELLED")) add("notice", dayOf(x.endedAt), x.state === "WITHDRAWN" ? "Resignation taken back" : "Exit cancelled", { own: false, notes: [said(x.endReason, by(x.endedById))] });
    }
    const exit = p.exits.find((x) => x.state === "CONFIRMED");
    if (!p.lastDay) return;
    const last = toDay(p.lastDay), theirs = !!exit || last < today;
    // Whose probation the company ended reads their last day and no other word (BR-4).
    if (p.noticeFrom) add("notice", toDay(p.noticeFrom), "Notice given", { own: theirs && b?.decision !== "ENDED" });
    add("last", last, "Last day", { own: theirs, notes: [exit && isOneOf(EXIT_KINDS, exit.kind) ? EXIT_KINDS[exit.kind] : null, p.reason], docs: exit ? take((f) => f.exitId === exit.id) : [] });
  });
  if (cameLater && !periods.some((p) => toDay(p.joinedOn) === known)) {
    const groups = startAt(known), { notes, changes } = about(groups);
    add("joined", known, `Known here from ${showDay(known)}`, { lines: inOrder(groups).filter((l) => l.to).map((l) => `${FIELD_LABEL[l.field]}: ${l.to}`), changes, notes: [...notes, unknown] });
  }

  const beside = (l: Line) => `${nowIs(l)}${l.from ? `, before ${l.from}` : ""}`;
  // The job and the grade of one promotion are one entry, even when saved apart.
  for (const day of new Set(current.filter((g) => g.promotion).map((g) => g.startsOn))) {
    const groups = current.filter((g) => g.promotion && g.startsOn === day), lines = inOrder(groups);
    current = current.filter((g) => !groups.includes(g));
    const first = lines.find((l) => l.field === "DESIGNATION" && l.to) ?? lines.find((l) => l.field === "GRADE")!;
    add("promotion", day, `Promoted to ${first.field === "GRADE" ? "grade " : ""}${first.to}`, {
      ...about(groups), promotion: true, lines: [...(first.from ? [`Before: ${first.from}`] : []), ...lines.filter((l) => l !== first).map(beside)],
      // Released before the day, it stands by itself for them until then (BR-3).
      docs: version === "own" && day > today ? [] : take((f) => f.kind === "PROMOTION" && (f.promotedOn ?? f.day) === day),
    });
  }
  for (const g of [...current, ...history.filter((x) => x.state === "corrected" || x.state === "undone")]) {
    const counts = g.state === "past" || g.state === "planned", [first, ...rest] = inOrder([g]), { notes, changes } = about([g]);
    add("change", g.startsOn, nowIs(first), { state: g.state, own: counts, notes, promotion: counts && g.lines.some((l) => l.to && PROMOTABLE.includes(l.field)) ? false : null, changes: counts ? changes : [], lines: [...(first.from ? [`Before: ${first.from}`] : []), ...rest.map(beside)] });
  }
  for (const f of letters) add("letter", f.added ? f.day : f.releasedOn!, f.name.replace(/\.(pdf|jpg|png)$/i, ""), { about: "letter", docs: [{ name: f.name, href: f.href }] });

  all.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.rank - a.rank));
  if (version === "own") return all.filter((e) => e.own && (e.day <= today || e.rank === RANK.last)).map(({ day, title, lines, docs }) => ({ day, title, lines, docs }));
  return all.map(({ rank: _, own: __, ...e }) => e);
}
