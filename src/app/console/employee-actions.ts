"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isId } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { companyToday, findPeople, findPerson, managerFrom, mayManage, pickLabel, setEmployeeAccess, type Person, type Viewer } from "@/lib/people/access";
import {
  addEmployee, changeValues, correctChange, editDetails, moveReports, openPrivate, Refused, rehire, retireItem, saveItem, savePrivate, setLeaving, Stale, undoChange,
  type Private, type Values,
} from "@/lib/people/changes";
import { ALWAYS, FIELD_LABEL, FIELDS, isDay, isKind, type Day, type Field } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { findEntry } from "@/lib/people/record";
import type { ActionResult } from "./actions";

/* Every action: who is asking, may they change this person, then one call into src/lib/people. A rule that says no becomes the form's message. */

const refuse = (why: string): never => { throw new Refused(why); };
const text = (f: FormData, k: string, max: number) => {
  const v = f.get(k);
  const s = typeof v === "string" ? v.trim() : "";
  return s.length > max ? refuse(`That is too long. Use at most ${max} characters.`) : s;
};
const need = (f: FormData, k: string, max: number, ask: string) => text(f, k, max) || refuse(ask);
const optionalDay = (f: FormData, k: string, what: string): Day | null => {
  const s = text(f, k, 40);
  return !s ? null : isDay(s) ? s : refuse(`Enter ${what} as a real date.`);
};
const day = (f: FormData, k: string, what: string): Day => optionalDay(f, k, what) ?? refuse(`Enter ${what}.`);
const email = (f: FormData, k: string) => {
  const s = text(f, k, 200);
  return !s ? null : z.string().email().safeParse(s).success ? s : refuse("Enter a valid email address.");
};
const reason = (f: FormData) => need(f, "reason", 300, "Say why. It stays in the history.");
const version = (f: FormData) => Number(text(f, "version", 9)) || 0;

/** An empty field was left alone; "none" clears it. */
async function valueOf(v: Viewer, f: FormData, name: string, field: Field): Promise<string | null | undefined> {
  const s = text(f, name, 200);
  if (!s) return undefined;
  if (s.toLowerCase() === "none") return ALWAYS.includes(field) ? refuse(`Everyone needs ${field === "LOCATION" ? "a location" : field === "LEGAL_ENTITY" ? "a legal entity" : "an employment type"}.`) : null;
  return field === "MANAGER" ? managerFrom(v, s) : s;
}
async function valuesOf(v: Viewer, f: FormData): Promise<Values> {
  const out: Values = {};
  for (const field of FIELDS) out[field] = await valueOf(v, f, field, field);
  return out;
}

/** The person, if this viewer may change them. */
async function mine(v: Viewer, id: unknown): Promise<Person> {
  const p = isId(id) ? await findPerson(v, id) : null;
  if (p && v.selves.includes(p.id)) throw new Refused("You can’t change your own record. Ask a Company Admin or another HR user.");
  if (!p || !mayManage(v, p)) throw new Refused("Employee not found.");
  return p;
}

async function answer(v: Viewer, work: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    if (e instanceof Stale) {
      revalidatePath("/console/employees", "layout"); // the page shows theirs, and saving again starts from it
      return { error: `${e.message} Here is the latest version; please make your change again.` };
    }
    if (!e.people.length) return { error: e.message };
    const seen = await findPeople(v, e.people);
    const names = seen.slice(0, 10).map((p) => p.name);
    if (seen.length > 10) names.push(`${seen.length - 10} more`);
    if (seen.length < e.people.length) names.push(names.length ? "others outside your access" : "people outside your access");
    return { error: `${e.message} ${names.join(", ")}.` };
  }
}

/** Back to the record, or to the list when the change moved them out of this viewer's access. */
async function done(v: Viewer, id: string): Promise<never> {
  revalidatePath("/console/employees", "layout");
  redirect((await findPerson(v, id)) ? `/console/employees/${id}?saved=1` : "/console/employees?moved=1");
}

/* ------------------------------ Employees ------------------------------ */

export async function createEmployee(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const number = need(f, "number", 32, "Enter an employee number.");
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/-]*$/u.test(number)) throw new Refused("An employee number may use letters, digits, spaces and . _ / -");
    const name = need(f, "name", 120, "Enter their name.");
    const workEmail = email(f, "workEmail");
    const joinedOn = day(f, "joinedOn", "the joining date");
    const values = await valuesOf(v, f);
    if (!values.LEGAL_ENTITY || !values.LOCATION || !values.EMPLOYMENT_TYPE) throw new Refused("Choose a legal entity, a location and an employment type.");
    if (!mayManage(v, { id: "", entityId: values.LEGAL_ENTITY, locationId: values.LOCATION, status: "active" })) throw new Refused("Choose a legal entity and a location you look after.");
    return done(v, await addEmployee(actor, { number, name, workEmail, joinedOn, values }));
  });
}

export async function changeEmployee(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const values = await valuesOf(v, f);
    if (Object.values(values).every((x) => x === undefined)) throw new Refused("Choose what changes.");
    await changeValues(actor, p.id, version(f), { values, startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f) });
    return done(v, p.id);
  });
}

export async function correctEntry(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const row = (await findEntry(p.id, text(f, "entry", 64))) ?? refuse("That entry has already been corrected or undone. Reload the page.");
    const field = row.field as Field;
    // Left as it was: keep that manager, even one who has left since and can no longer be chosen.
    const value = row.manager && text(f, "value", 200) === pickLabel(row.manager) ? row.managerId : await valueOf(v, f, "value", field);
    if (value === undefined) throw new Refused(`Choose what ${FIELD_LABEL[field].toLowerCase()} should have been.`);
    await correctChange(actor, p.id, version(f), row.id, { value, startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f) });
    return done(v, p.id);
  });
}

export async function undoEntry(id: string, atVersion: number, entry: string): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, id);
    if (!isId(entry) || !Number.isInteger(atVersion)) throw new Refused("That entry was not found. Reload the page.");
    await undoChange(actor, p.id, atVersion, entry);
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: "Undone." };
  });
}

export async function saveEmployeeDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    await editDetails(actor, p.id, version(f), { name: need(f, "name", 120, "Enter their name."), workEmail: email(f, "workEmail"), joinedOn: day(f, "joinedOn", "the joining date") });
    return done(v, p.id);
  });
}

export async function saveLeaving(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const [noticeFrom, lastDay] = [optionalDay(f, "noticeFrom", "the notice date"), optionalDay(f, "lastDay", "the last day")];
    await setLeaving(actor, p.id, version(f), { noticeFrom, lastDay, reason: noticeFrom || lastDay ? reason(f) : null });
    return done(v, p.id);
  });
}

export async function rehireEmployee(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    await rehire(actor, p.id, version(f), { joinedOn: day(f, "joinedOn", "the new joining date"), values: await valuesOf(v, f) });
    return done(v, p.id);
  });
}

export async function moveTeam(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const boss = await findPerson(v, text(f, "id", 64));
    if (!boss) throw new Refused("Employee not found.");
    // Each box carries the person and the version it was shown with.
    const chosen = new Map(f.getAll("person").map((x) => String(x).split(" ")).map(([id, at]) => [id, Number(at) || 0] as const).filter(([id]) => isId(id)));
    if (!chosen.size) throw new Refused("Choose who moves.");
    const people = (await findPeople(v, [...chosen.keys()])).filter((p) => mayManage(v, p));
    if (people.length !== chosen.size) throw new Refused("Some of these people can’t be moved by you. Reload the page.");
    const managerId = await managerFrom(v, need(f, "MANAGER", 200, "Choose the new manager."));
    await moveReports(actor, boss.id, people.map((p) => ({ id: p.id, version: chosen.get(p.id)! })), { managerId, startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f) });
    return done(v, boss.id);
  });
}

/* ------------------------------ Private details ------------------------------ */

/** Logged before anything is returned (FR-B14). */
export async function showPrivate(id: string): Promise<{ error: string } | { details: Private | null }> {
  const { viewer: v, actor } = await requirePeople();
  const p = await findPerson(v, id, "full");
  return p ? { details: await openPrivate(actor, p.id) } : { error: "Employee not found." };
}

export async function savePrivateDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const birthDate = optionalDay(f, "birthDate", "the date of birth");
    if (birthDate && birthDate >= actor.today) throw new Refused("The date of birth must be in the past.");
    const details = {
      personalEmail: email(f, "personalEmail"), phone: text(f, "phone", 40) || null, birthDate, address: text(f, "address", 500) || null,
      emergencyName: text(f, "emergencyName", 120) || null, emergencyPhone: text(f, "emergencyPhone", 40) || null,
    };
    try {
      await savePrivate(actor, p.id, version(f), details);
    } catch (e) {
      // The form still shows the old details, so saving it again would undo what the other person wrote.
      if (e instanceof Stale) return { error: `${e.message} Reload the page, open the private details again and make your change there.` };
      throw e;
    }
    return done(v, p.id);
  });
}

/* ------------------------------ Structure and access ------------------------------ */

export async function saveStructureItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const [id, kind] = [text(f, "id", 64), f.get("kind")];
    if (!isKind(kind)) throw new Refused("That list was not found. Reload the page.");
    await saveItem(actor, id ? { id } : { kind }, { name: need(f, "name", 80, "Enter a name."), code: text(f, "code", 20) || null, parentId: text(f, "parentId", 64) || null });
    revalidatePath("/console/structure");
    if (id) redirect(`/console/structure?kind=${kind}`);
    return { ok: true, message: "Added." };
  });
}

export async function retireStructureItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    await retireItem(actor, text(f, "id", 64), f.get("retired") === "1");
    revalidatePath("/console/structure");
    return undefined;
  });
}

/** Which HR users may see employees: Company Admin decides. */
export async function saveHrAccess(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireRole("SUPER_ADMIN");
  const ids = (k: string) => f.getAll(k).filter(isId);
  const who = f.get("who");
  if (who !== "none" && who !== "everyone" && who !== "chosen") return { error: "Choose who they may see." };
  try {
    await setEmployeeAccess({ id: u.id, today: await companyToday() }, text(f, "userId", 64), who === "none" ? null : { everyone: who === "everyone", entityIds: ids("entity"), locationIds: ids("location") });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/console/admins");
  return { ok: true, message: "Access saved." };
}
