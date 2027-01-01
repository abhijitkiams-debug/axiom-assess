/**
 * The Agent page (agent-chases FR-E2 to E5, DESIGN section 8): what waits for the one who answers for it, its switches, the last 30 days and the log.
 * What waits is checked again here, so nothing stands on it that is done. The dashboard takes one thing from here: what is wrong with the agent.
 */
import { isId } from "../access";
import { prisma } from "../db";
import { fieldOn } from "../field/reach";
import { companyZone } from "../people/access";
import { Refused } from "../people/changes";
import { addDays, showDay, toDay, todayIn, type Day } from "../people/fields";
import { notSent, type Card, type Sender } from "./list";
import { agentRan, keyOf, stillOpen, workingDays } from "./run";
import { agentSetup, agentWrite, answeredBy, mayAgent } from "./setup";
import type { Why } from "./who";
import { KINDS, type Kind } from "./words";

/** What waits is shown this far; the number beside it counts all of it. */
const MOST = 50, LOG_PAGE = 50, MONTH = 30;
const NOT_FOUND = "That was not found. Reload the page.";
const ORDER = Object.keys(KINDS) as Kind[];

const REASON: Record<Why, string> = {
  OWN: "Yours to do", NO_SIGNIN: "Has no sign-in", NO_PAGE: "Can’t open the page for it", NO_REMINDERS: "Wants no reminders", NO_CONSENT: "Didn’t agree to messages", OVER: "Too late to ask",
};
const BECAME: Record<string, string> = {
  WAITING: "Waits to be sent", SENT: "Sent", TOLD: "Told another way", AWAY: "Away, not sent", WRONG: "Said to be wrong", GONE: "Not needed any more", STOPPED: "Stopped",
};

/** `thing` and `detail`: as the dashboard has them. `who`: of whom it is asked. `days`: when they were asked. `by`: who said it is wrong. */
export type Waits = { id: string; what: string; thing: string; detail: string | null; who: string | null; href: string; days: Day[]; by: string | null; reason: string | null };
type Few = { items: Waits[]; n: number };
export type AgentPage = {
  may: "sees" | "sends"; on: boolean; since: Day | null; named: boolean; ran: { day: Day; time: string } | null; trouble: string[];
  kinds: { kind: Kind; name: string; on: boolean; needs: "WORDS" | null }[];
  three: Few; wrong: Few; yours: Few; notSent: { cards: (Card & { by: string })[] }; /** Kinds that couldn't be checked just now. */ unread: string[];
  month: { asked: number; done: number; not: number };
  log: { rows: { id: string; day: Day; to: string; kinds: string[]; sender: string; became: string }[]; n: number; page: number; size: number };
};

/** Null: this page isn't theirs. */
export async function agentPage(u: Sender, page: number, now = new Date()): Promise<AgentPage | null> {
  const may = await mayAgent(u);
  if (may === "no") return null;
  const zone = await companyZone(), today = todayIn(zone, now), back = new Date(addDays(today, -MONTH));
  const [s, field, ran, trouble, boss, asks, unsent, asked, done, n] = await Promise.all([
    agentSetup(), fieldOn(), agentRan(), agentTrouble(now), answeredBy(today), prisma.agentAsk.findMany({ where: { endedOn: null, why: { not: null } }, orderBy: [{ since: "asc" }, { id: "asc" }] }), notSent(u, today),
    prisma.agentAsk.count({ where: { askedOn: { gte: back } } }), prisma.agentAsk.count({ where: { askedOn: { gte: back }, end: "DONE" } }), prisma.agentMessage.count(),
  ]);
  const used = ORDER.filter((k) => asks.some((a) => a.kind === k)), open = await stillOpen(used, today);
  const live = new Map([...open.values()].flatMap((o) => o?.asked ?? []).map((a) => [keyOf(a.kind, a.ref, a.userId), a]));

  const told = asks.filter((a) => a.why === "THREE" || a.why === "WRONG").map((a) => a.id), at = Math.min(page, Math.max(1, Math.ceil(n / LOG_PAGE)));
  const [history, log] = await Promise.all([
    told.length ? prisma.agentMessage.findMany({ where: { askIds: { hasSome: told }, state: { in: ["SENT", "TOLD", "WRONG"] } }, orderBy: { at: "asc" } }) : [],
    prisma.agentMessage.findMany({ orderBy: [{ writtenOn: "desc" }, { id: "asc" }], skip: (at - 1) * LOG_PAGE, take: LOG_PAGE }),
  ]);
  const ids = [...asks.map((a) => a.userId), ...history.map((m) => m.byId), ...unsent.first.values(), ...log.flatMap((m) => [m.toId, m.firstSenderId, m.byId])].filter((id) => id !== null);
  const names = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } })).map((p) => [p.id, p.name])), name = (id: string | null) => (id && names.get(id)) || null;
  const kindOf = new Map((await prisma.agentAsk.findMany({ where: { id: { in: log.flatMap((m) => m.askIds) } }, select: { id: true, kind: true } })).map((a) => [a.id, a.kind]));

  const lists = { three: [] as Waits[], wrong: [] as Waits[], yours: [] as Waits[] };
  for (const a of [...asks].sort((x, y) => ORDER.indexOf(x.kind as Kind) - ORDER.indexOf(y.kind as Kind))) {
    const of = live.get(keyOf(a.kind, a.ref, a.userId));
    if (!of) continue;
    const sticky = a.why === "THREE" ? "three" : a.why === "WRONG" ? "wrong" : null, why = of.why ?? (a.userId === boss ? "OWN" : null);
    if (!sticky && !why) continue; // Asked again from the next run on.
    const about = sticky ? history.filter((m) => m.askIds.includes(a.id)) : [];
    lists[sticky ?? "yours"].push({
      id: a.id, what: KINDS[of.kind].name, thing: of.row.what, detail: of.row.detail, who: name(a.userId), href: of.row.href,
      days: about.filter((m) => m.state !== "WRONG").map((m) => todayIn(zone, m.at!)), by: name(about.findLast((m) => m.state === "WRONG")?.byId ?? null), reason: sticky ? null : REASON[why!],
    });
  }
  const few = (items: Waits[]): Few => ({ items: items.slice(0, MOST), n: items.length });
  return {
    may, on: s.on, since: s.since, named: !!s.accountable && !!s.standIn, trouble, unread: used.filter((k) => open.get(k) === null).map((k) => KINDS[k].name),
    ran: ran && { day: ran.day, time: new Date(ran.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: zone }) },
    kinds: ORDER.filter((k) => field || !KINDS[k].field).map((kind) => { const needs = KINDS[kind].candidates && !s.words ? "WORDS" as const : null; return { kind, name: KINDS[kind].name, on: !needs && s.kinds.includes(kind), needs }; }),
    three: few(lists.three), wrong: few(lists.wrong), yours: few(lists.yours), notSent: { cards: unsent.cards.map((c) => ({ ...c, by: name(unsent.first.get(c.id)!) ?? "Somebody" })) },
    month: { asked, done, not: asked - done },
    log: {
      n, page: at, size: LOG_PAGE, rows: log.map((m) => {
        const kinds = new Set(m.askIds.map((id) => kindOf.get(id))), other = m.byId && m.byId !== m.firstSenderId;
        return { id: m.id, day: toDay(m.writtenOn), to: name(m.toId) ?? "Somebody", kinds: ORDER.filter((k) => kinds.has(k)).map((k) => KINDS[k].name), sender: name(m.firstSenderId) ?? "Somebody", became: BECAME[m.state] + (other ? ` by ${name(m.byId) ?? "somebody"}` : "") };
      }),
    },
  };
}

/** Each in a sentence; none while it is off or all is well. A day it missed is a working day that has gone by (FR-E5). */
export async function agentTrouble(now = new Date()): Promise<string[]> {
  const s = await agentSetup();
  if (!s.on) return [];
  const today = todayIn(await companyZone(), now), ran = await agentRan();
  if (!(await answeredBy(today))) return ["Nobody can answer for the agent today, so it writes nothing. Company Admin can name somebody else in Settings."];
  const last = ran && ran.day > s.since! ? ran.day : s.since!, { passed } = await workingDays([null], today);
  return [
    ...(passed(null, last) >= 2 ? [ran ? `The agent hasn’t run since ${showDay(ran.day)}.` : `The agent hasn’t run since it was switched on, on ${showDay(s.since)}.`] : []),
    ...(ran?.failed.length ? [`These couldn’t be read at the last run, so nothing new was written about them: ${ran.failed.map((k) => KINDS[k].name).join(", ")}.`] : []),
  ];
}

const sends = async (u: Sender, id: string, db: Parameters<typeof mayAgent>[1]) => { if (!isId(id) || (await mayAgent(u, db)) !== "sends") throw new Refused(NOT_FOUND); };

/** What its sender didn't send goes back to them, and their two days begin again. */
export const giveBack = (u: Sender, id: string, today: Day): Promise<void> => agentWrite(async (tx) => {
  await sends(u, id, tx);
  const m = await tx.agentMessage.findFirst({ where: { id, state: "WAITING" } });
  if (!m || m.senderId === m.firstSenderId) throw new Refused(NOT_FOUND);
  await tx.agentMessage.update({ where: { id }, data: { senderId: m.firstSenderId, since: new Date(today) } });
});

/** From the first message, after three without an answer or when somebody said it was wrong. The day of the last one stays, so nobody is asked twice in two days. */
export const askAgain = (u: Sender, id: string): Promise<void> => agentWrite(async (tx) => {
  await sends(u, id, tx);
  const { count } = await tx.agentAsk.updateMany({ where: { id, endedOn: null, why: { in: ["THREE", "WRONG"] } }, data: { why: null, times: 0 } });
  if (!count) throw new Refused(NOT_FOUND);
});
