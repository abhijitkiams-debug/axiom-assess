/** Reading the offer form. Anything wrong is Refused, whose message goes back to the person saving. */
import { bossFrom, managerFrom, type Viewer } from "../people/access";
import { TYPE_LABEL, type EmploymentType } from "../people/fields";
import { need, optionalDay, refuse, text } from "../people/form";
import { readUpload } from "./files";
import type { OfferInput, Signature, Typed } from "./offers";
import type { Owner, TaskInput } from "./setup";

/** A letter's own blanks travel as fields with this in front of their name. */
export const BLANK_FIELD = "blank ";

/** `uploaded`: the version being changed has an uploaded letter, which stays when no other is chosen. */
export async function offerInput(v: Viewer, f: FormData, uploaded: boolean): Promise<OfferInput> {
  const id = (k: string) => text(f, k, 200) || null;
  const type = id("EMPLOYMENT_TYPE");
  if (type && !Object.hasOwn(TYPE_LABEL, type)) refuse("Choose an employment type from the list.");
  const manager = id("MANAGER");
  return {
    name: text(f, "name", 120), title: text(f, "title", 120),
    entityId: text(f, "LEGAL_ENTITY", 200), locationId: text(f, "LOCATION", 200), departmentId: id("DEPARTMENT"), gradeId: id("GRADE"), designationId: id("DESIGNATION"), costCentreId: id("COST_CENTRE"),
    managerId: manager && (await bossFrom(v, manager)), employmentType: type as EmploymentType | null,
    ...(f.has("employerId") && { employerId: id("employerId") }),
    joinOn: optionalDay(f, "joinOn", "the joining date"), answerBy: optionalDay(f, "answerBy", "the last day to answer"),
    letter: await letterFrom(f, uploaded),
  };
}

/** A task as typed: who, and how many days before or after the day it goes by. */
export async function taskInput(v: Viewer, f: FormData): Promise<TaskInput> {
  const [owner, days] = [text(f, "owner", 20) as Owner, text(f, "days", 4)];
  return {
    name: text(f, "name", 200), owner, ownerId: owner === "PERSON" ? await managerFrom(v, need(f, "person", 200, "Choose the person from the list.")) : null,
    deskId: text(f, "deskId", 64) || null, kindId: text(f, "kindId", 64) || null,
    days: days === "" ? NaN : f.get("when") === "before" ? 0 - Number(days) : Number(days),
  };
}

const PNG ="data:image/png;base64,";
export function signatureFrom(f: FormData): Signature {
  const drawn = text(f, "drawn", 100_000); // a picture of a signature; what is in it is checked before it is used
  const password = String(f.get("password") ?? "").slice(0, 200); // as typed, spaces and all
  return { typedName: text(f, "typedName", 200), password, drawn: drawn.startsWith(PNG) ? new Uint8Array(Buffer.from(drawn.slice(PNG.length), "base64")) : undefined };
}

export async function letterFrom(f: FormData, uploaded: boolean): Promise<OfferInput["letter"]> {
  if (f.get("letter") === "template") {
    const templateId = text(f, "templateId", 200);
    const typed: Typed = Object.fromEntries([...f.entries()].flatMap(([k, s]) => (k.startsWith(BLANK_FIELD) && typeof s === "string" ? [[k.slice(BLANK_FIELD.length), s]] : [])));
    return templateId ? { templateId, typed } : null;
  }
  const file = f.get("file");
  if (!file || typeof file === "string" || !file.size) return uploaded ? "keep" : null;
  const up = await readUpload(file, ["pdf"]);
  return "error" in up ? refuse(up.error) : { file: up };
}
