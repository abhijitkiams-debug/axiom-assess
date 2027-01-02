/**
 * Everything that waits for one person (easy-to-use FR-5, DESIGN section 5). The number beside Inbox counts these very rows, so a number and its list can't
 * differ. Each kind comes from the function its own page lists, so whose it is, is decided there and not here.
 */
import { interviews } from "./access";
import { waitingToSend } from "./agent/list";
import { fixesFor } from "./attendance/fixes";
import { swapsAsked, swapsFor } from "./attendance/rosters";
import { prisma } from "./db";
import { deskWaits, heldBy, PATIENCE } from "./desks/assets";
import { STATES } from "./desks/line";
import { helpWaits, unreadReplies } from "./desks/questions";
import { myExitTasks, teamExits } from "./exit/exits";
import { viewsWanted } from "./exit/probation";
import { contextFor, dated, inOrder, lastLogged, lineRows, timed, type Row } from "./home/lines";
import { fmtSlot } from "./interviews";
import { timesToAnswer } from "./interview-times/mine";
import { waitingFor } from "./leave/requests";
import { dayCount, showSpan } from "./leave/show";
import { myTasks } from "./offers/joining";
import type { Viewer } from "./people/access";
import { showDay, todayIn, toDay } from "./people/fields";
import { isOpen, policiesFor } from "./policies/policies";
import type { SessionUser } from "./session";

/** Each kind, by what it is called on the page. */
export const KINDS = {
  leave: "Leave", fix: "Corrections", swap: "Swapped days", offer: "Offers to approve", resignation: "Resignations", letter: "Letters asked for",
  view: "Probation views", leaver: "Leaving your team", task: "Tasks", item: "Items to confirm", trade: "Swaps with you", policy: "Policies to accept",
  reply: "Replies to you", desk: "Your desk", time: "Interview times", message: "Messages to send",
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (x: unknown): x is Kind => typeof x === "string" && Object.hasOwn(KINDS, x);

/** What a line may be answered with, where a yes or a no is all it needs. */
export type Act = { as: "leave" | "giveBack" | "fix" | "swap" } | { as: "item"; seq: number; tag: string; desk: string };
export type Waits = Row & { kind: Kind; act?: Act };
type Bare = Omit<Row, "late" | "lateBy" | "word" | "who">;

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** `failed`: kinds that couldn't be read just now. What they hold is in neither the list nor the number. */
export async function inboxOf(u: Pick<SessionUser, "id" | "role" | "staff">, v: Viewer): Promise<{ rows: Waits[]; failed: Kind[] }> {
  const c = await contextFor(v, {}), me = v.employeeId;
  const on = (at: Date) => todayIn(c.zone, at);
  /** Where each works, whose working days decide what is late. */
  const places = async (ids: string[]) => new Map(!ids.length ? [] : (await prisma.$queryRaw<{ id: string; at: string | null }[]>`SELECT "id", "locationId" AS at FROM employees_as_of(${v.today}::date) WHERE "id" = ANY(${ids})`).map((p) => [p.id, p.at]));
  const waited = async <T extends { employeeId: string; place?: string | null }>(limit: number, rows: T[], row: (r: T) => Bare) => {
    const at = await places([...new Set(rows.flatMap((r) => (r.place === undefined ? [r.employeeId] : [])))]);
    return timed(c, limit, rows.map((r) => ({ ...row(r), who: null, place: r.place ?? at.get(r.employeeId) ?? null })));
  };
  /** Nobody has said by when. */
  const since = (rows: Bare[]): Row[] => rows.map((r) => ({ ...r, who: null, word: "Since", late: false, lateBy: 0 }));
  const due = (word: string, rows: Bare[]) => dated(c, word, rows.map((r) => ({ ...r, who: null })));
  const act = <R extends Row>(rows: R[], of: (id: string) => Act) => rows.map((r) => ({ ...r, act: of(r.id) }));

  const read: [Kind, () => Promise<(Row & { act?: Act })[]>][] = [
    ["leave", async () => {
      const asks = await waitingFor(v), back = new Set(asks.filter((r) => r.cancelFrom).map((r) => r.id)), again = await lastLogged(c, "leave.cancel.ask", [...back]);
      return act(await waited(c.limits.leave, asks, (r) => ({
        id: r.id, what: r.name, since: again.get(r.id) ?? r.askedOn, href: "?kind=leave",
        detail: r.cancelFrom ? `Gives back ${r.type} from ${showDay(r.cancelFrom)}` : `${r.type}, ${showSpan(r)}, ${dayCount(r.days)}${r.needsDocument ? ", document missing" : ""}${r.note ? `. “${r.note}”` : ""}`,
      })), (id) => ({ as: back.has(id) ? "giveBack" : "leave" }));
    }],
    ["fix", async () => act(await waited(c.limits.fixes, await fixesFor(v), (r) => ({ id: r.id, what: r.name, detail: `${showDay(r.day)}: ${r.wants}. “${r.reason}”`, since: r.askedOn, href: "?kind=fix" })), () => ({ as: "fix" }))],
    ["swap", async () => {
      const swaps = await swapsFor(v), agreed = await lastLogged(c, "attendance.swap.agree", swaps.map((s) => s.id));
      return act(await waited(c.limits.fixes, swaps.map((s) => ({ ...s, employeeId: s.from.id })), (s) => ({ id: s.id, what: `${s.from.name} and ${s.to.name}`, detail: `${showDay(s.day)}. Both agreed`, since: agreed.get(s.id) ?? s.askedOn, href: "?kind=swap" })), () => ({ as: "swap" }));
    }],
    // These three wait for HR, and the dashboard lists the same ones.
    ["offer", async () => (v.scope ? lineRows(c, "approvals") : [])],
    ["resignation", async () => (v.scope ? lineRows(c, "resignations") : [])],
    ["letter", async () => (v.scope ? lineRows(c, "letters") : [])],
    ["view", async () => due("Ends", (await viewsWanted(v)).map((p) => ({ id: p.id, what: p.name, detail: "Tell HR what you suggest", since: p.endsOn, href: "/my/approvals" })))],
    ["leaver", async () => since((await teamExits(v)).filter((e) => e.state === "ASKED").map((e) => ({ id: e.id, what: e.name, detail: e.askedLastDay ? `Asked for ${showDay(e.askedLastDay)} as the last day. HR confirms it` : "HR confirms the last day", since: on(e.askedAt), href: "/my/approvals" })))],
    ["task", async () => {
      const [joining, leaving] = await Promise.all([myTasks(v), myExitTasks(v)]);
      return due("Due", [
        ...joining.filter((t) => !t.done).map((t) => ({ id: t.id, what: t.task, detail: `${t.name} joins ${showDay(t.joinOn)}`, since: t.due, href: "/my/tasks" })),
        ...leaving.filter((t) => !t.done).map((t) => ({ id: t.id, what: t.task, detail: `${t.name}’s last day is ${showDay(t.lastDay)}`, since: t.due, href: "/my/tasks" })),
      ]);
    }],
    ["item", async () => {
      const mine = me ? ((await heldBy([me])).get(me) ?? []).filter((h) => h.confirm) : [], of = new Map(mine.map((h) => [h.id, h]));
      return act(await waited(PATIENCE, mine.map((h) => ({ ...h, employeeId: me! })), (h) => ({ id: h.id, what: `${h.kind} ${h.tag}`, detail: `${h.desk} gave it to you. Do you have it?`, since: h.since, href: "/my/tasks" })), (id) => { const h = of.get(id)!; return { as: "item", seq: h.seq, tag: h.tag, desk: h.desk }; });
    }],
    ["trade", async () => since(me ? (await swapsAsked(me, v.today)).map((s) => ({ id: s.id, what: s.from.name, detail: `Wants to swap ${showDay(toDay(s.day))} with you`, since: on(s.createdAt), href: "/my/roster" })) : [])],
    ["policy", async () => (await policiesFor(v)).filter(isOpen).flatMap((p) => due("Due", [{ id: p.id, what: p.name, detail: null, since: p.due ?? v.today, href: `/my/documents/${p.id}` }]).map((r) => ({ ...r, late: p.state === "late" })))],
    ["reply", async () => since(me ? (await unreadReplies(me)).map((q) => ({ id: q.id, what: q.kind, detail: `${q.desk} has written to you`, since: on(q.at), href: `/my/help/${q.id}` })) : [])],
    ["desk", async () => {
      const [items, questions] = await Promise.all([deskWaits(v), helpWaits(v)]);
      return [
        ...items.map((i): Row => {
          const leaves = i.holder?.lastDay, is = leaves ? "to come back" : i.step === "DAMAGED" ? "damaged" : i.late ? "not confirmed yet" : STATES[i.state].toLowerCase();
          return { id: i.id, what: `${i.kind} ${i.tag}`, detail: [i.holder?.name, is].filter(Boolean).join(", "), who: null, word: leaves ? "Last day" : "Since", since: leaves || i.on, late: i.late, lateBy: 0, href: `/my/desk/items/${i.id}` };
        }),
        ...questions.map((q): Row => ({ ...(q.due ? due("Due", [{ id: q.id, what: q.asker, detail: `${q.kind}, a question to ${q.desk}`, since: q.due, href: `/my/desk/questions/${q.id}` }]) : since([{ id: q.id, what: q.asker, detail: `${q.kind}, a question to ${q.desk}`, since: q.askedOn, href: `/my/desk/questions/${q.id}` }]))[0], late: q.late })),
      ];
    }],
    ["time", async () => since(interviews(u) ? (await timesToAnswer(u.id)).map((b) => ({ id: b.id, what: b.student.name, detail: `${b.round.drive.title}, ${b.round.title}: ${fmtSlot(b.startsAt)}`, since: on(b.askedAt ?? b.createdAt), href: "/console/interviews" })) : [])],
    ["message", async () => since((await waitingToSend(u.id)).map((m) => ({ id: m.id, what: "A reminder", detail: `${many(m.askIds.length, "thing")} in it`, since: toDay(m.writtenOn), href: u.role === "EMPLOYEE" || u.role === "CANDIDATE" ? "/my/to-send" : "/console/to-send" })))],
  ];
  const done = await Promise.allSettled(read.map(([, rows]) => rows())), failed: Kind[] = [];
  const all = done.flatMap((r, i): Waits[] => {
    const kind = read[i][0];
    if (r.status === "fulfilled") return r.value.map((x) => ({ ...x, kind, who: null })); // all of it is with the reader
    console.error("[inbox] a kind failed", kind, r.reason instanceof Error ? r.reason.name : "");
    failed.push(kind);
    return [];
  });
  // Somebody's manager who is HR as well answers it as HR.
  const asHr = new Set(all.filter((r) => r.kind === "resignation").map((r) => r.id));
  return { rows: all.filter((r) => r.kind !== "leaver" || !asHr.has(r.id)).sort(inOrder), failed };
}
