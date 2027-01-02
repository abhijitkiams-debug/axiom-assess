"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isId } from "@/lib/access";
import { bossFrom, findPeople, findPerson, managerFrom, mayManage, notBack, notUnder, pickLabel, type Person, type Viewer } from "@/lib/people/access";
import {
  addEmployee, changeValues, correctChange, editDetails, giveManager, markPromotion, moveReports, Refused, rehire, retireItem, saveItem, savePrivate, Stale, undoChange,
  type Values,
} from "@/lib/people/changes";
import { ALWAYS, FIELD_LABEL, FIELDS, isKind, NUMBER_RULE, showDay, type Field } from "@/lib/people/fields";
import { contact, day, email, moreFrom, need, optionalDay, refuse, text, version } from "@/lib/people/form";
import { openDetails, staffPapers } from "@/lib/people/paper-list";
import { removePhoto } from "@/lib/people/photo";
import { recount } from "@/lib/leave/requests";
import { deleteGroup, groupUses, leaveByDepartment, membersOf, readRules, RULES, saveGroup } from "@/lib/people/groups";
import { movedBy } from "@/lib/time/setup";
import { requirePeople, requireStructure } from "@/lib/people/guard";
import { setCandidate } from "@/lib/people/hiring";
import { findEntry } from "@/lib/people/record";
import { giveSignIns, linkSignIn, stopSignIn } from "@/lib/people/signins";
import { writeSheet } from "@/lib/sheets";
import type { ActionResult } from "./actions";

/* Every action: who is asking, may they change this person, then one call into src/lib/people. A rule that says no becomes the form's message. */

const reason = (f: FormData) => need(f, "reason", 300, "Say why. It stays in the history.");

/** An empty field was left alone; "none" clears it. */
async function valueOf(v: Viewer, f: FormData, name: string, field: Field): Promise<string | null | undefined> {
  const s = text(f, name, 200);
  if (!s) return undefined;
  if (s.toLowerCase() === "none") return ALWAYS.includes(field) ? refuse(`Everyone needs ${field === "LOCATION" ? "a location" : field === "LEGAL_ENTITY" ? "a legal entity" : "an employment type"}.`) : null;
  return field === "MANAGER" ? bossFrom(v, s) : s;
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
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const number = need(f, "number", 32, "Enter an employee number.");
    if (!NUMBER_RULE.test(number)) throw new Refused("An employee number may use letters, digits, spaces and . _ / -");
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
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const values = await valuesOf(v, f);
    if (Object.values(values).every((x) => x === undefined)) throw new Refused("Choose what changes.");
    await changeValues(actor, p.id, version(f), { values, startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f), promotion: f.get("promotion") === "1" });
    return done(v, p.id);
  });
}

/** Calls what moved on that day a promotion, or no longer. */
export async function setPromotion(id: string, atVersion: number, on: string, yes: boolean): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, id);
    if (!Number.isInteger(atVersion)) throw new Refused("That entry was not found. Reload the page.");
    await markPromotion(actor, p.id, atVersion, String(on), yes === true);
    for (const path of ["/console/employees", "/my"]) revalidatePath(path, "layout");
    return { ok: true, message: "Saved." };
  });
}

export async function correctEntry(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const row = (await findEntry(p.id, text(f, "entry", 64))) ?? refuse("That entry has already been corrected or undone. Reload the page.");
    const field = row.field as Field;
    // Left as it was: keep that manager, even one who has left since and can no longer be chosen.
    const value = row.manager && text(f, "value", 200) === pickLabel(row.manager) ? row.managerId : await valueOf(v, f, "value", field);
    if (value === undefined) throw new Refused(`Choose what ${FIELD_LABEL[field].toLowerCase()} should have been.`);
    if (field === "MANAGER") { notUnder(v, value); await notBack(v, p.id, row.id); }
    await correctChange(actor, p.id, version(f), row.id, { value, startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f) });
    return done(v, p.id);
  });
}

export async function undoEntry(id: string, atVersion: number, entry: string): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, id);
    if (!isId(entry) || !Number.isInteger(atVersion)) throw new Refused("That entry was not found. Reload the page.");
    if ((await findEntry(p.id, entry))?.field === "MANAGER") await notBack(v, p.id, entry);
    await undoChange(actor, p.id, atVersion, entry);
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: "Undone." };
  });
}

export async function saveEmployeeDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    await editDetails(actor, p.id, version(f), { name: need(f, "name", 120, "Enter their name."), workEmail: email(f, "workEmail"), joinedOn: day(f, "joinedOn", "the joining date") });
    return done(v, p.id);
  });
}

export async function rehireEmployee(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    await rehire(actor, p.id, version(f), { joinedOn: day(f, "joinedOn", "the new joining date"), values: await valuesOf(v, f) });
    return done(v, p.id);
  });
}

export async function moveTeam(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const boss = await findPerson(v, text(f, "id", 64));
    if (!boss) throw new Refused("Employee not found.");
    await moveReports(actor, boss.id, await ticked(v, f), await newManager(v, f));
    return done(v, boss.id);
  });
}

/** Each box carries the person and the version it was shown with. */
async function ticked(v: Viewer, f: FormData) {
  const chosen = new Map(f.getAll("person").map((x) => String(x).split(" ")).map(([id, at]) => [id, Number(at) || 0] as const).filter(([id]) => isId(id)));
  if (!chosen.size) throw new Refused("Choose who moves.");
  const people = (await findPeople(v, [...chosen.keys()])).filter((p) => mayManage(v, p));
  if (people.length !== chosen.size) throw new Refused("Some of these people can’t be moved by you. Reload the page.");
  return people.map((p) => ({ id: p.id, version: chosen.get(p.id)! }));
}
const newManager = async (v: Viewer, f: FormData) =>
  ({ managerId: await bossFrom(v, need(f, "MANAGER", 200, "Choose the new manager.")), startsOn: day(f, "startsOn", "the date it starts"), reason: reason(f) });

/** From the chart's gaps: whoever is ticked, whoever they report to now (hr-home FR-C9). */
export async function giveNewManager(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const people = await ticked(v, f);
    const x = await newManager(v, f), moved = await giveManager(actor, people, x), same = people.length - moved;
    revalidatePath("/console", "layout");
    return { ok: true, message: `${moved} ${moved === 1 ? "person has" : "people have"} a new manager from ${showDay(x.startsOn)}. It is in their history.${same ? ` ${same} already reported to them.` : ""}` };
  });
}

/* ------------------------------ Private details ------------------------------ */

/** Logged before anything is returned (FR-B14). */
export async function showPrivate(id: string): Promise<{ error: string } | Awaited<ReturnType<typeof openDetails>>> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  const p = await findPerson(v, id, "full");
  return p ? openDetails(actor, p.id) : { error: "Employee not found." };
}

export async function removeTheirPhoto(id: string): Promise<ActionResult> {
  const { viewer: v } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    await removePhoto(v, (await mine(v, id)).id);
    revalidatePath("/console/employees", "layout");
    return { ok: true };
  });
}

export async function savePrivateDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople("EMPLOYEES");
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const birthDate = optionalDay(f, "birthDate", "the date of birth");
    if (birthDate && birthDate >= actor.today) throw new Refused("The date of birth must be in the past.");
    try {
      await savePrivate(actor, p.id, version(f), { ...contact(f), birthDate, more: moreFrom(f, (await staffPapers()).more) });
    } catch (e) {
      // The form still shows the old details, so saving it again would undo what the other person wrote.
      if (e instanceof Stale) return { error: `${e.message} Reload the page, open the private details again and make your change there.` };
      throw e;
    }
    return done(v, p.id);
  });
}

/* ------------------------------ Sign-ins, and where they were hired from ------------------------------ */

/* Sign-ins are HR's and a Company Admin's alone: whoever has someone's password can read and approve as them, so a company-made role never gets one (ADR-016, D2). */

/** Gives one person a sign-in, or with `again` a new password; with `link`, links the account that already has their work email instead. */
export async function giveSignIn(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    const link = text(f, "link", 64);
    const password = link ? await linkSignIn(actor, p.id, link) : ((await giveSignIns(actor, [p], text(f, "again", 1) === "1"))[0]?.password ?? refuse("Their sign-in has changed. Reload the page."));
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: password ? `One-time password: ${password}\nGive it to them yourself. It is not shown again.` : "Linked. They sign in as before, with the same password." };
  });
}

export async function endSignIn(id: string): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    await stopSignIn(actor, (await mine(v, id)).id);
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: "Stopped." };
  });
}

const AT_ONCE = 100; // hashing a password is slow on purpose
/** Sign-ins for the people ticked. The passwords exist only in the file this returns. */
export async function giveManySignIns(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    const ids = [...new Set(f.getAll("person").filter(isId))];
    if (!ids.length) throw new Refused("Choose who gets a sign-in.");
    if (ids.length > AT_ONCE) throw new Refused(`Choose at most ${AT_ONCE} people at a time.`);
    const given = await giveSignIns(actor, (await findPeople(v, ids)).filter((p) => mayManage(v, p)));
    if (!given.length) throw new Refused("None of these people can be given a sign-in any more. Reload the page.");
    const file = await writeSheet(["Employee number", "Name", "Signs in with", "One-time password"], given.map((g) => [g.number, g.name, g.email, g.password]));
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: `${given.length} ${given.length === 1 ? "person has" : "people have"} a sign-in.`, data: { file: file.toString("base64") } };
  });
}

export async function saveHiredFrom(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople(); // it opens their tests and scorecards on the record, which only HR reads there
  return answer(v, async () => {
    const p = await mine(v, f.get("id"));
    await setCandidate(actor, p.id, version(f), need(f, "who", 200, "Enter their login ID or email."));
    return done(v, p.id);
  });
}

export async function clearHiredFrom(id: string, atVersion: number): Promise<ActionResult> {
  const { viewer: v, actor } = await requirePeople();
  return answer(v, async () => {
    await setCandidate(actor, (await mine(v, id)).id, Number(atVersion) || 0, null);
    revalidatePath("/console/employees", "layout");
    return { ok: true, message: "Unlinked." };
  });
}

/* ------------------------------ Groups ------------------------------ */

const rulesOf = (f: FormData) => readRules(Object.fromEntries(RULES.map((k) => [k, f.getAll(k)])));

/** Whoever changes a group that leave or attendance goes by changes it for everyone in it, and only those who see everyone may (time-and-exit BR-2). */
async function mayRegroup(v: Viewer, id: string) {
  if (v.scope !== "all" && (await groupUses(id)).length) throw new Refused("Leave, attendance or a policy goes by this group, so only someone who looks after everyone can change it.");
}

/** Who would be in it, while the rules are still being chosen, and how many people's leave policy or work pattern would change. */
export async function previewGroup(f: FormData): Promise<{ total: number; names: string[]; moved: number }> {
  const { viewer } = await requireStructure();
  const id = f.get("id"), rules = rulesOf(f);
  const used = viewer.scope === "all" && isId(id) && (await groupUses(id)).length > 0;
  return { ...(await membersOf(viewer, rules)), moved: used ? await movedBy(id, rules, viewer.today) : 0 };
}

export async function savePeopleGroup(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requireStructure();
  return answer(v, async () => {
    const id = text(f, "id", 64) || null;
    if (id) await mayRegroup(v, id);
    await saveGroup(actor, id, { name: need(f, "name", 80, "Enter a name."), rules: rulesOf(f) });
    if (id && (await groupUses(id)).length) await recount(v.today);
    revalidatePath("/console/groups");
    if (id) redirect("/console/groups?saved=1");
    return { ok: true, message: "Added." };
  });
}

export async function removePeopleGroup(id: string): Promise<ActionResult> {
  const { viewer: v, actor } = await requireStructure();
  return answer(v, async () => {
    await deleteGroup(actor, isId(id) ? id : "");
    revalidatePath("/console/groups");
    return undefined;
  });
}

/* ------------------------------ Structure and access ------------------------------ */

export async function saveStructureItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requireStructure();
  return answer(v, async () => {
    const [id, kind] = [text(f, "id", 64), f.get("kind")];
    if (!isKind(kind)) throw new Refused("That list was not found. Reload the page.");
    const moved = id && kind === "DEPARTMENT" ? await leaveByDepartment() : false;
    // A department's place decides who is in a group, and so whose leave policy is whose.
    const head = text(f, "head", 200);
    const headId = !f.has("head") ? undefined : head ? await managerFrom(v, head, "Choose the head from the list.") : null;
    await saveItem(actor, id ? { id } : { kind }, { name: need(f, "name", 80, "Enter a name."), code: text(f, "code", 20) || null, parentId: text(f, "parentId", 64) || null, headId }, moved && v.scope !== "all");
    if (moved) await recount(v.today);
    revalidatePath("/console/structure");
    if (id) redirect(`/console/structure?kind=${kind}`);
    return { ok: true, message: "Added." };
  });
}

export async function retireStructureItem(_: ActionResult, f: FormData): Promise<ActionResult> {
  const { viewer: v, actor } = await requireStructure();
  return answer(v, async () => {
    await retireItem(actor, text(f, "id", 64), f.get("retired") === "1");
    revalidatePath("/console/structure");
    return undefined;
  });
}

