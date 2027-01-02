/**
 * What one person has to send today, and what they say became of it (agent-chases Part B, DESIGN section 7). The words are made here, each time, from
 * what is still open. Somebody else's message "isn't there". A number never gets onto a page: only into the address WhatsApp is opened with (D5).
 */
import { Prisma, type AgentMessage } from "@prisma/client";
import { isId } from "../access";
import { companyId, prisma } from "../db";
import { companyToday } from "../people/access";
import { Refused, type Tx } from "../people/changes";
import { toDay, type Day } from "../people/fields";
import type { SessionUser } from "../session";
import { getBaseUrl } from "../settings";
import { agentRan, keyOf, stillOpen } from "./run";
import { agentWrite, answeredBy, kindsOn, mayAgent } from "./setup";
import type { Asked } from "./who";
import { digits, firstName, MAY_WRITE, textOf, whatsapp, words, type Kind, type Open } from "./words";

export type Sender = Pick<SessionUser, "id" | "role" | "name">;
/** `before`: the last time. `direct`: WhatsApp opens at the person. */
export type Card = { id: string; to: string; nth: number; before: Day | null; text: string; things: { id: string; words: string }[]; direct: boolean };
/** `gone`: messages whose things were all done since. `unread`: something couldn't be checked, and isn't shown. */
export type Looked = { cards: Card[]; gone: number; unread: boolean };

const NOT_FOUND = "That message was not found. Reload the page.";
const openOf = (a: Asked): Open => ({ kind: a.kind, day: a.row.since, staff: a.staff, desk: a.desk });

/** These messages, checked against what waits now. What is done drops out of them for good, and one with nothing left is gone. */
async function look(from: Sender, where: Prisma.AgentMessageWhereInput, today: Day): Promise<Looked & { urls: Map<string, string> }> {
  const list = await prisma.agentMessage.findMany({ where: { ...where, state: "WAITING" }, orderBy: [{ writtenOn: "asc" }, { id: "asc" }], include: { to: { select: { name: true } } } });
  const none = { cards: [], gone: 0, unread: false, urls: new Map<string, string>() };
  if (!list.length) return none;
  const asks = new Map((await prisma.agentAsk.findMany({ where: { id: { in: list.flatMap((m) => m.askIds) }, endedOn: null, why: null } })).map((a) => [a.id, a])), used = new Set([...asks.values()].map((a) => a.kind));
  const on = (await kindsOn()).filter((k) => used.has(k));
  const [open, boss, company, base] = await Promise.all([stillOpen(on, today), answeredBy(today), prisma.company.findUniqueOrThrow({ where: { id: companyId() }, select: { name: true } }), getBaseUrl()]);
  const now = new Map([...open.values()].flatMap((o) => o?.asked ?? []).map((a) => [keyOf(a.kind, a.ref, a.userId), a]));

  let gone = 0, unread = false;
  const live: { m: (typeof list)[number]; things: { id: string; times: number; askedOn: Date | null; of: Asked }[] }[] = [];
  for (const m of list) {
    const things: (typeof live)[number]["things"] = [], done: string[] = [];
    for (const id of m.askIds) {
      const a = asks.get(id), of = a && now.get(keyOf(a.kind, a.ref, a.userId));
      if (a && open.get(a.kind as Kind) === null) unread = true;
      else if (a && of && !of.why && of.userId !== boss && (of.senderId ?? boss) === m.firstSenderId) things.push({ id, times: a.times, askedOn: a.askedOn, of });
      else done.push(id);
    }
    // By what is taken out, since the run may be adding to it at this moment. One that goes keeps what it was about, for the log.
    if (done.length === m.askIds.length) gone += await prisma.$executeRaw`UPDATE "AgentMessage" SET "state" = 'GONE', "at" = ${new Date()} WHERE "id" = ${m.id} AND "state" = 'WAITING' AND "askIds" <@ ${done}`;
    else if (done.length) await prisma.$executeRaw`UPDATE "AgentMessage" SET "askIds" = ARRAY(SELECT x FROM unnest("askIds") x WHERE x <> ALL(${done})) WHERE "id" = ${m.id} AND "state" = 'WAITING'`;
    if (things.length && !things[0].of.away) live.push({ m, things }); // on leave today: it rests, and nobody is told why
  }
  const numbers = await numbersOf(from.id, live.map((l) => ({ id: l.m.id, toId: l.m.toId, of: l.things[0].of }))), urls = new Map<string, string>();
  const cards = live.map(({ m, things }): Card => {
    const text = textOf({ to: m.to.name, from: from.name, company: company.name, base, open: things.map((x) => openOf(x.of)) }), number = numbers.get(m.id) ?? null;
    urls.set(m.id, whatsapp(text, number));
    const before = things.map((x) => x.askedOn).filter((d) => d !== null).sort((a, b) => +b - +a)[0];
    return { id: m.id, to: firstName(m.to.name), nth: Math.max(...things.map((x) => x.times)) + 1, before: before ? toDay(before) : null, text, things: things.map((x) => ({ id: x.id, words: words([openOf(x.of)]).list[0] })), direct: number !== null };
  });
  return { cards, gone, unread, urls };
}

/** For each message, the number it may open at: the one somebody gave for their manager and nobody else, or a candidate's own from the application this is about. */
async function numbersOf(from: string, list: { id: string; toId: string; of: Asked }[]): Promise<Map<string, string>> {
  const given = new Map((await prisma.workReminder.findMany({ where: { userId: { in: list.filter((l) => l.of.staff && l.of.managerId === from).map((l) => l.toId) }, number: { not: null } }, select: { userId: true, number: true } })).map((r) => [r.userId, r.number]));
  const theirs = list.filter((l) => !l.of.staff), applied = !theirs.length ? [] : await prisma.$queryRaw<{ userId: string; driveId: string; phone: string | null }[]>`
    SELECT a."userId", p."driveId", a."phone" FROM "Application" a JOIN "Opening" p ON p."id" = a."openingId" LEFT JOIN "FieldIdentity" i ON i."applicationId" = a."id"
    WHERE a."userId" = ANY(${theirs.map((l) => l.toId)}) AND (strpos(a."consentText", ${MAY_WRITE}) > 0 OR strpos(i."consentText", ${MAY_WRITE}) > 0)`;
  const phone = new Map(applied.map((a) => [`${a.userId} ${a.driveId}`, a.phone]));
  return new Map(list.flatMap((l) => { const n = l.of.staff ? given.get(l.toId) : digits(phone.get(`${l.toId} ${l.of.driveId}`) ?? ""); return n ? [[l.id, n] as const] : []; }));
}

/** On nobody's list but the sender's own. What they didn't send in time is the accountable person's (FR-B6). */
const own = (userId: string): Prisma.AgentMessageWhereInput => ({ senderId: userId, firstSenderId: userId });
const moved = (m: AgentMessage) => m.senderId !== m.firstSenderId;

/** `behind`: how many more wait for room on the list. */
export async function toSend(u: Sender, on?: Day): Promise<Looked & { behind: number }> {
  const [{ urls: _, ...r }, ran] = await Promise.all([look(u, own(u.id), on ?? (await companyToday())), agentRan()]);
  return { ...r, behind: ran?.behind[u.id] ?? 0 };
}
/** What nobody sent, for the two who answer for the agent; the caller has asked `mayAgent`. */
export const notSent = async (u: Sender, today: Day) => {
  const list = (await prisma.agentMessage.findMany({ where: { state: "WAITING" } })).filter(moved), { urls: _, ...r } = await look(u, { id: { in: list.map((m) => m.id) } }, today);
  return { ...r, first: new Map(list.map((m) => [m.id, m.firstSenderId])) };
};
/** For the Inbox. To whom isn't said: only the list itself checks each, and hides who is away or no longer theirs to write to. */
export const waitingToSend = (userId: string) => prisma.agentMessage.findMany({ where: { ...own(userId), state: "WAITING" }, select: { id: true, writtenOn: true, askIds: true } });

/** Theirs to send, or nobody's and they answer for the agent. */
async function theirs(u: Sender, id: string, db: Tx | typeof prisma = prisma): Promise<AgentMessage | null> {
  const m = isId(id) ? await db.agentMessage.findUnique({ where: { id } }) : null;
  return m && (moved(m) ? (await mayAgent(u, db)) === "sends" : m.senderId === u.id) ? m : null;
}

/** Where WhatsApp opens. "gone": nothing of it waits any more, or the agent was stopped. Null: there is no such message. */
export async function openFor(u: Sender, id: string, on?: Day): Promise<{ url: string } | "gone" | "unread" | null> {
  const m = await theirs(u, id);
  if (!m) return null;
  const r = await look(u, { id }, on ?? (await companyToday())), url = r.urls.get(id);
  return url ? { url } : r.unread ? "unread" : "gone";
}

/**
 * "TOLD": told them some other way, which counts as sent. Said twice, it counts once. Axiom never says so by itself (BR-2). `shown`: what stood in the
 * message they saw; only that was asked. The rest is in the next one.
 */
export const said = async (u: Sender, id: string, what: "SENT" | "TOLD" | "AWAY" | { wrong: string[] }, on?: Day, shown?: string[]): Promise<void> => {
  const today = on ?? (await companyToday());
  return agentWrite(async (tx) => {
    const m = await theirs(u, id, tx), by = { byId: u.id, at: new Date() };
    if (!m) throw new Refused(NOT_FOUND);
    if (m.state === "STOPPED") throw new Refused("The agent was stopped in between, so this wasn’t counted.");
    if (m.state !== "WAITING") return;
    if (typeof what === "string") {
      const askIds = shown ? m.askIds.filter((a) => shown.includes(a)) : m.askIds;
      if (!askIds.length) throw new Refused("This message has changed. Reload the page.");
      await tx.agentMessage.update({ where: { id }, data: { state: what, askIds, ...by } });
      if (what !== "AWAY") await tx.agentAsk.updateMany({ where: { id: { in: askIds }, endedOn: null }, data: { times: { increment: 1 }, askedOn: new Date(today) } });
      return;
    }
    const wrong = m.askIds.filter((a) => what.wrong.includes(a)), rest = m.askIds.filter((a) => !wrong.includes(a));
    if (!wrong.length) throw new Refused("Choose what is wrong.");
    await tx.agentAsk.updateMany({ where: { id: { in: wrong }, endedOn: null }, data: { why: "WRONG" } });
    if (!rest.length) { await tx.agentMessage.update({ where: { id }, data: { state: "WRONG", ...by } }); return; }
    // What is right still waits to be sent; the log keeps what was wrong beside it.
    await tx.agentMessage.update({ where: { id }, data: { askIds: rest } });
    await tx.agentMessage.create({ data: { toId: m.toId, senderId: m.senderId, firstSenderId: m.firstSenderId, askIds: wrong, writtenOn: m.writtenOn, since: m.since, state: "WRONG", ...by } });
  });
};
