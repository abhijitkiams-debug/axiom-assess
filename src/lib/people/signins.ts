/**
 * Sign-ins for employees (hrms-foundation, DESIGN-PART-B section 6). A person signs in with their work email: with an account of their own
 * (role EMPLOYEE), or with the staff or candidate account that already has that email, which keeps its role. Nothing is emailed (FR-B23).
 * Who may call these is decided by src/lib/people/access.ts, before.
 */
import bcrypt from "bcryptjs";
import type { Role } from "../session";
import { prisma } from "../db";
import { generatePassword, isUniqueViolation } from "../students";
import { behindOffer } from "../offers/access";
import { notYours } from "../openings/referrals";
import type { Person } from "./access";
import { checkAdmins, isAdmin, log as logged, peopleWrite, Refused, type Actor, type Tx } from "./changes";
import { hasLeft } from "./fields";

/**
 * none: can be given one. on, off: has their own. own: signs in with a staff or candidate account.
 * account: their email belongs to an account that can be linked. taken: it is another employee's sign-in.
 */
export type SignIn = { state: "none" | "on" | "off" | "own" | "account" | "taken" | "noEmail" | "left"; email: string | null; role?: Role; holderId?: string; lastLoginAt?: Date | null };

export async function signInsOf(people: Person[], db: Tx | typeof prisma = prisma): Promise<Map<string, SignIn>> {
  const users = await db.user.findMany({
    where: { OR: [{ id: { in: people.flatMap((p) => p.userId ?? []) } }, { email: { in: people.flatMap((p) => p.workEmail ?? []), mode: "insensitive" } }] },
    select: { id: true, email: true, role: true, active: true, lastLoginAt: true, employee: { select: { id: true } } },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const byEmail = new Map(users.map((u) => [u.email?.toLowerCase(), u]));
  return new Map(people.map((p): [string, SignIn] => {
    const mine = p.userId && byId.get(p.userId);
    if (mine) return [p.id, { state: mine.role !== "EMPLOYEE" ? "own" : mine.active ? "on" : "off", email: mine.email, role: mine.role, holderId: mine.id, lastLoginAt: mine.lastLoginAt }];
    if (p.status === "left") return [p.id, { state: "left", email: p.workEmail }];
    if (!p.workEmail) return [p.id, { state: "noEmail", email: null }];
    const holder = byEmail.get(p.workEmail);
    return [p.id, { state: !holder ? "none" : holder.employee ? "taken" : "account", email: p.workEmail, role: holder?.role, holderId: holder?.id }];
  }));
}

const HASHES = 25; // at a time: hashing keeps the processor busy, and others are using the site
/** New one-time passwords. Saving one ends every session that used the old password. */
export async function secrets(n: number) {
  const one = async () => {
    const password = generatePassword();
    return { password, data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true, passwordChangedAt: new Date(), active: true } };
  };
  const out: Awaited<ReturnType<typeof one>>[] = [];
  while (out.length < n) out.push(...(await Promise.all(Array.from({ length: Math.min(HASHES, n - out.length) }, one))));
  return out;
}

/** An account got a new password: its person's offer, now or later, shows it beside what they signed (offer-and-join, DESIGN section 3). */
const renewed = (tx: Tx, actor: Actor, userId: string) => tx.auditLog.create({ data: { actorId: actor.id, action: "reset-password", entity: "user", entityId: userId } });

const log = (tx: Tx, actor: Actor, entityId: string, did: "given" | "password" | "linked" | "stopped", role: Role) =>
  logged(tx, actor, "signin", entityId, { did, role });

export type Given = { number: string; name: string; email: string; password: string };

/** A sign-in for everyone here who can have one and has none; `again` gives those who have one a new password. Anyone else is passed over. */
export async function giveSignIns(actor: Actor, people: Person[], again = false): Promise<Given[]> {
  const fits = (s?: SignIn) => !!s && (s.state === "none" || s.state === "off" || (again && (s.state === "on" || (s.state === "own" && s.role === "CANDIDATE"))));
  const before = await signInsOf(people);
  const chosen = people.filter((p) => p.status !== "left" && fits(before.get(p.id)));
  const keys = await secrets(chosen.length); // before the write, which holds up everyone else's saves
  try {
    return await peopleWrite(async (tx) => {
      const fresh = new Map((await tx.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${actor.today}::date) WHERE "id" = ANY(${chosen.map((p) => p.id)})`).map((p) => [p.id, p]));
      const states = await signInsOf([...fresh.values()], tx);
      const behind = await behindOffer([...states.values()].flatMap((s) => s.holderId ?? []), tx); // a new password would open their letter
      const given: Given[] = [];
      for (const [i, { id }] of chosen.entries()) {
        const [p, s] = [fresh.get(id), states.get(id)];
        if (!p || !s || p.status === "left" || !fits(s) || (s.holderId && behind.get(s.holderId)?.some((b) => b.employeeId !== id))) continue; // it has changed since: they stay on the list
        const { password, data } = keys[i];
        const u = s.state === "none" ? await tx.user.create({ data: { ...data, role: "EMPLOYEE", email: s.email, name: p.name }, select: { id: true } })
          : await tx.user.update({ where: { id: s.holderId }, data, select: { id: true } });
        if (s.state === "none") await tx.employee.update({ where: { id }, data: { userId: u.id, version: { increment: 1 } }, select: { id: true } });
        await renewed(tx, actor, u.id);
        await log(tx, actor, id, s.state === "on" || s.state === "own" ? "password" : "given", s.role ?? "EMPLOYEE");
        given.push({ number: p.number, name: p.name, email: s.email!, password });
      }
      return given;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new Refused("One of these email addresses was just taken by another account. Nobody was given a sign-in. Try again.");
    throw e;
  }
}

/**
 * Links the account that already has their work email. Staff keep their password. A candidate gets a new one, returned here:
 * that email was typed in by whoever added them, so the old password may not be theirs.
 */
export async function linkSignIn(actor: Actor, id: string, userId: string): Promise<string | null> {
  const [key] = await secrets(1);
  return peopleWrite(async (tx) => {
    const [p] = await tx.$queryRaw<Person[]>`SELECT * FROM employees_as_of(${actor.today}::date) WHERE "id" = ${id}`;
    if (!p || p.status === "left") throw new Refused("They have left, so they cannot sign in.");
    if (p.userId) throw new Refused("They already have a sign-in. Reload the page.");
    const s = (await signInsOf([p], tx)).get(id)!;
    if (s.state !== "account" || s.holderId !== userId) throw new Refused("That account has changed. Reload the page.");
    // A last day ends the sign-in, so whoever links an admin's account could also shut it.
    if (s.role === "SUPER_ADMIN" && !(await isAdmin(tx, actor))) throw new Refused("Only a Company Admin can link a Company Admin’s account.");
    const candidate = s.role === "CANDIDATE";
    // The offer they joined on is theirs to read here too, so only another one is in the way.
    if (candidate && (await behindOffer([userId], tx)).get(userId)?.some((b) => b.employeeId !== id)) throw new Refused("That account has an open offer, or papers in a mandate. It can be linked once those have ended.");
    // Until they have joined, a new password in the hands of whoever referred them would decide for them (openings BR-5).
    if (candidate && !(await tx.employee.count({ where: { id, candidateId: userId } }))) await notYours(actor.id, { users: [userId] }, tx);
    const { active } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { active: true } });
    if (!active && !candidate) throw new Refused("That account is switched off. A Company Admin can switch it on under Users.");
    await tx.employee.update({ where: { id }, data: { userId, version: { increment: 1 }, ...(candidate && { candidateId: userId }) }, select: { id: true } });
    if (candidate) {
      await tx.user.update({ where: { id: userId }, data: key.data, select: { id: true } });
      await renewed(tx, actor, userId);
    }
    await checkAdmins(tx, actor, [id]);
    await log(tx, actor, id, "linked", s.role!);
    return candidate ? key.password : null;
  });
}

/** Their own sign-in is switched off. A staff or candidate account is only let go: it was there before, and goes on as it was. */
export function stopSignIn(actor: Actor, id: string): Promise<void> {
  return peopleWrite(async (tx) => {
    const e = await tx.employee.findUnique({ where: { id }, select: { user: { select: { id: true, role: true, active: true } }, periods: { select: { joinedOn: true, lastDay: true } } } });
    if (!e?.user || (e.user.role === "EMPLOYEE" && !e.user.active)) throw new Refused("They have no sign-in. Reload the page.");
    // The link is what keeps a leaver out of an account that is otherwise still switched on.
    if (e.user.role !== "EMPLOYEE" && hasLeft(e.periods, actor.today)) throw new Refused("They have left, so they already can’t sign in.");
    if (e.user.role === "EMPLOYEE") await tx.user.update({ where: { id: e.user.id }, data: { active: false }, select: { id: true } });
    else await tx.employee.update({ where: { id }, data: { userId: null, version: { increment: 1 } }, select: { id: true } });
    await log(tx, actor, id, "stopped", e.user.role);
  });
}
