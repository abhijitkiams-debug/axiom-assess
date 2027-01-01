/**
 * The agent's day (agent-chases FR-A5 to A8, B6, B7, DESIGN section 5). Once a day it asks the dashboard's lines what is open, and keeps of whom that is
 * asked and how often. It writes to its own tables and nowhere else (BR-1), all of it in one go, and sends nothing (BR-2).
 */
import { randomUUID } from "node:crypto";
import type { AgentAsk } from "@prisma/client";
import { wallClock } from "../attendance/day";
import { activeCompanies } from "../company";
import { companyId, prisma, runAs } from "../db";
import { homeFor, linesFor } from "../home/lines";
import { companyZone } from "../people/access";
import type { Tx } from "../people/changes";
import { addDays, toDay, todayIn, type Day } from "../people/fields";
import { placeDays } from "../time/place";
import { AGENT_LIST, agentSetup, agentWrite, answeredBy, kindsOn } from "./setup";
import { everyone, whoFor, type Asked } from "./who";
import { KINDS, type Kind } from "./words";

/** Nine in the morning, two working days between messages, five after "they are away", three messages (spec section 10). */
const HOUR = 9, AGAIN = 2, AFTER_AWAY = 5, UNSENT = 2, LOOK_BACK = 60;
const KEY = "agent.ran";

export type AgentRan = { day: Day; at: string; failed: Kind[]; /** For each sender, how many more would have a message were there room. */ behind: Record<string, number> };
export const agentRan = async (db: Pick<typeof prisma, "setting"> = prisma): Promise<AgentRan | null> => ((await db.setting.findFirst({ where: { key: KEY } }))?.value as AgentRan | undefined) ?? null;

/** `ids`: what is on the line, asked about yet or not. */
export type StillOpen = Map<Kind, { ids: Set<string>; asked: Asked[] } | null>;
/** What is open now, and of whom it is asked. Null: that line couldn't be read, so nobody knows. */
export async function stillOpen(kinds: Kind[], today: Day): Promise<StillOpen> {
  const { words } = await agentSetup(); // the lawyer's yes, without which no candidate is written to, whatever they agreed to before
  const v = everyone(today), lines = await homeFor(v, {}, linesFor(v).filter((l) => (kinds as string[]).includes(l.key))), rows = new Map(lines.map((l) => [l.line.key as Kind, l.rows]));
  return new Map(await Promise.all(kinds.map(async (kind): Promise<[Kind, { ids: Set<string>; asked: Asked[] } | null]> => {
    const mine = rows.get(kind) ?? [];
    if (rows.get(kind) === null) return [kind, null];
    try {
      return [kind, { ids: new Set(mine.map((r) => r.id)), asked: (await whoFor(kind, mine, today)).map((a) => (a.why || a.staff || words ? a : { ...a, why: "NO_CONSENT" as const })) }];
    } catch (e) {
      console.error("[agent] who is asked was not found", kind, e instanceof Error ? e.name : "unknown");
      return [kind, null];
    }
  })));
}

/** How many working days of a place have passed since a day, today included; and whether today is one. */
export async function workingDays(places: Iterable<string | null>, today: Day) {
  const at = new Map(await Promise.all([...new Set(places)].map(async (p) => [p, (await placeDays(p, addDays(today, -LOOK_BACK), today)).filter((d) => d.work > 0).map((d) => d.day)] as const)));
  return { passed: (place: string | null, since: Day) => at.get(place)!.filter((d) => d > since).length, works: (place: string | null) => at.get(place)!.at(-1) === today };
}

export const keyOf = (kind: string, ref: string, userId: string | null) => `${kind} ${ref} ${userId ?? ""}`;
type Live = { ask: Pick<AgentAsk, "id" | "times" | "kind">; of: Asked };
/** One message: to whom, and from whose list. */
const pair = (to: string, sender: string) => `${to} ${sender}`;

/** One company, inside its lock. Null: it is off, not 9:00 yet, done for today, or nobody can answer for it. */
export async function runAgent(now = new Date()): Promise<{ wrote: number; closed: number; failed: Kind[] } | null> {
  if (!(await agentSetup()).on) return null;
  const zone = await companyZone(), today = todayIn(zone, now), date = new Date(today);
  if (wallClock(zone)(now) % 1440 < HOUR * 60 || ((await agentRan())?.day ?? "") >= today) return null;
  const read = await kindsOn(), open = await stillOpen(read, today), failed = read.filter((k) => open.get(k) === null);
  const { passed, works } = await workingDays([...open.values()].flatMap((o) => o?.asked.map((a) => a.place) ?? []), today);

  return agentWrite(async (tx) => {
    const boss = await answeredBy(today, tx), kinds = await kindsOn(tx); // stopped while it was reading, none are on
    if (!boss || !(await agentSetup(tx)).on || ((await agentRan(tx))?.day ?? "") >= today) return null;

    /* What is open, against what was */
    const found = new Map(kinds.flatMap((k) => open.get(k)?.asked ?? []).map((a) => [keyOf(a.kind, a.ref, a.userId), { ...a, why: a.why ?? (a.userId === boss ? ("OWN" as const) : null) }]));
    const ends = { DONE: [] as string[], MOVED: [] as string[], OFF: [] as string[] }, whys = new Map<string | null, string[]>(), unread = new Set<string>(), live: Live[] = [];
    for (const ask of await tx.agentAsk.findMany({ where: { endedOn: null } })) {
      const kind = ask.kind as Kind, on = kinds.includes(kind), line = open.get(kind), key = keyOf(ask.kind, ask.ref, ask.userId), of = found.get(key);
      if (!on) ends.OFF.push(ask.id);
      else if (!line) unread.add(ask.id);
      else if (!of) ends[line.ids.has(ask.ref) ? "MOVED" : "DONE"].push(ask.id);
      else {
        found.delete(key);
        const silent = KINDS[kind].most === 3 && ask.times >= 3 && ask.askedOn && passed(of.place, toDay(ask.askedOn)) >= AGAIN;
        const why = ask.why === "THREE" || ask.why === "WRONG" ? ask.why : of.why ?? (silent ? "THREE" : null);
        if (why !== ask.why) whys.set(why, [...(whys.get(why) ?? []), ask.id]);
        if (!why && ask.times < KINDS[kind].most) live.push({ ask, of });
      }
    }
    for (const [end, ids] of Object.entries(ends)) if (ids.length) await tx.$executeRaw`UPDATE "AgentAsk" SET "endedOn" = ${today}::date, "end" = ${end} WHERE "id" = ANY(${ids})`;
    for (const [why, ids] of whys) await tx.$executeRaw`UPDATE "AgentAsk" SET "why" = ${why} WHERE "id" = ANY(${ids})`;
    const fresh = [...found.values()].map((of) => ({ of, ask: { id: randomUUID(), kind: of.kind, ref: of.ref, userId: of.userId, why: of.why, since: date, times: 0 } }));
    await tx.agentAsk.createMany({ data: fresh.map((f) => f.ask) });
    live.push(...fresh.filter((f) => !f.of.why));

    /* Who is due a message, and with what in it */
    const groups = new Map<string, Live[]>();
    for (const l of live) { const key = pair(l.of.userId!, l.of.senderId ?? boss), g = groups.get(key); if (g) g.push(l); else groups.set(key, [l]); }
    const last = await lastAsked(tx, zone, today);
    /** An interview time doesn't wait, since it is soon given up; nor does it make the rest wait. */
    const due = (g: Live[]): Live[] => {
      const { place, away, userId } = g[0].of, { asked, away: since } = last(userId!);
      if (away || !works(place) || (since && passed(place, since) < AFTER_AWAY)) return [];
      return !asked || passed(place, asked) >= AGAIN ? g : g.filter((l) => KINDS[l.of.kind].most === 1);
    };

    /* What nobody has sent yet */
    const onList = new Map<string, number>(), waits = new Set<string>();
    for (const m of await tx.agentMessage.findMany({ where: { state: "WAITING" } })) {
      const key = pair(m.toId, m.firstSenderId), g = groups.get(key) ?? [], mine = new Set(g.map((l) => l.ask.id)), keep = m.askIds.filter((id) => mine.has(id) || unread.has(id));
      if (!keep.length) { await tx.agentMessage.update({ where: { id: m.id }, data: { state: "GONE", at: now } }); continue; }
      waits.add(key);
      const moved = m.senderId !== m.firstSenderId, rests = g.length > 0 && g[0].of.away; // nobody could send it, so its two days begin again
      const late = !moved && !rests && m.firstSenderId !== boss && g.length > 0 && passed(g[0].of.place, toDay(m.since)) >= UNSENT;
      const senderId = moved || late ? boss : m.senderId, askIds = [...new Set([...keep, ...due(g).map((l) => l.ask.id)])];
      if (rests || senderId !== m.senderId || askIds.join() !== m.askIds.join()) await tx.agentMessage.update({ where: { id: m.id }, data: { senderId, askIds, ...((late || rests) && { since: date }) } });
      if (!moved && !late) onList.set(senderId, (onList.get(senderId) ?? 0) + 1); // the others are on the Agent page
    }

    /* New ones, the oldest first, while there is room */
    const oldest = (g: Live[]) => g.reduce((d, l) => (l.of.row.since < d ? l.of.row.since : d), g[0].of.row.since);
    const next = [...groups].filter(([key]) => !waits.has(key)).map(([key, g]) => ({ key, g: due(g) })).filter((n) => n.g.length).map((n) => ({ ...n, since: oldest(n.g) })).sort((a, b) => a.since.localeCompare(b.since) || a.key.localeCompare(b.key));
    const write: { toId: string; senderId: string; firstSenderId: string; askIds: string[]; writtenOn: Date; since: Date }[] = [], behind: Record<string, number> = {};
    for (const { g } of next) {
      const toId = g[0].of.userId!, senderId = g[0].of.senderId ?? boss, n = onList.get(senderId) ?? 0;
      if (n >= AGENT_LIST) { behind[senderId] = (behind[senderId] ?? 0) + 1; continue; }
      onList.set(senderId, n + 1);
      write.push({ toId, senderId, firstSenderId: senderId, askIds: g.map((l) => l.ask.id), writtenOn: date, since: date });
    }
    await tx.agentMessage.createMany({ data: write });
    const value: AgentRan = { day: today, at: now.toISOString(), failed, behind };
    await tx.setting.upsert({ where: { companyId_key: { companyId: companyId(), key: KEY } }, update: { value }, create: { key: KEY, value } });
    return { wrote: write.length, closed: ends.DONE.length, failed };
  }, 60_000);
}

/** When somebody was last asked, by anyone and apart from interview times, and since when they are said to be away. */
async function lastAsked(tx: Tx, zone: string, today: Day) {
  const back = new Date(addDays(today, -LOOK_BACK));
  const asked = new Map((await tx.agentAsk.groupBy({ by: ["userId"], where: { askedOn: { gte: back }, kind: { not: "times" } }, _max: { askedOn: true } })).map((a) => [a.userId, toDay(a._max.askedOn!)]));
  const away = new Map((await tx.agentMessage.groupBy({ by: ["toId"], where: { state: "AWAY", at: { gte: back } }, _max: { at: true } })).map((m) => [m.toId, todayIn(zone, m._max.at!)]));
  return (userId: string) => ({ asked: asked.get(userId) ?? null, away: away.get(userId) ?? null });
}

let busy = false;
/** What the clock calls, once a minute. */
export async function everyCompanysAgent(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    for (const id of await activeCompanies()) await runAs(id, () => runAgent()).catch((e) => console.error(`[agent] the day of ${id} was not written`, e instanceof Error ? e.name : "unknown"));
  } finally {
    busy = false;
  }
}
