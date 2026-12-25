/**
 * Reading another system's sheet (hrms-foundation, DESIGN-PART-B section 5, steps 1 to 3). Pure.
 * It suggests, HR decides: a heading, a word or a date that could mean two things is asked about, never guessed.
 */
import type { SheetRow, Sheets } from "../sheets";
import { addDays, ALWAYS, FIELD_LABEL, FIELDS, isDay, type Day, type EmploymentType, type Field, type Status } from "./fields";

export type FileKind = "PEOPLE" | "HISTORY";
export const PRIVATE_KEYS = ["personalEmail", "phone", "birthDate", "address", "emergencyName", "emergencyPhone"] as const;
/** What we hold, one name for each. */
export type Key = "number" | "name" | "workEmail" | "joinedOn" | "noticeFrom" | "lastDay" | "leavingReason" | "status" | "startsOn" | "reason" | "knownFrom" | Field | (typeof PRIVATE_KEYS)[number];
/** What a column can be matched to. */
export type Target = Key | "firstName" | "middleName" | "lastName";

export const KEY_LABEL: Record<Target, string> = {
  number: "Employee number", name: "Full name", firstName: "First name", middleName: "Middle name", lastName: "Last name", workEmail: "Work email",
  joinedOn: "Joining date", noticeFrom: "Notice from", lastDay: "Last day", leavingReason: "Reason for leaving", status: "Status",
  ...FIELD_LABEL,
  personalEmail: "Personal email", phone: "Phone", birthDate: "Date of birth", address: "Address", emergencyName: "Emergency contact", emergencyPhone: "Emergency phone",
  startsOn: "Date of the change", reason: "Reason",
  knownFrom: "Known here from", // only in our own export
};
export const TARGETS: Record<FileKind, Target[]> = {
  PEOPLE: ["number", "name", "firstName", "middleName", "lastName", "workEmail", "joinedOn", "noticeFrom", "lastDay", "leavingReason", "status", ...FIELDS, ...PRIVATE_KEYS],
  HISTORY: ["number", "startsOn", ...FIELDS, "reason"],
};
const DATES: Target[] = ["joinedOn", "noticeFrom", "lastDay", "birthDate", "startsOn", "knownFrom"];

/** Something HR has to settle before the import can go on. */
export class Unclear extends Error { name = "Unclear"; }

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** Two words that differ only in case or spaces are the same word. */
export const wordKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/* ------------------------------ Headings ------------------------------ */

/** Headings seen in common exports, best first. */
const KNOWN: Partial<Record<Target, string>> = {
  number: "employeenumber employeeid employeecode employeeno empid empno empcode ecode staffid staffnumber staffcode",
  name: "fullname employeename displayname employeefullname empname name",
  firstName: "firstname givenname", middleName: "middlename", lastName: "lastname surname familyname",
  workEmail: "workemail officialemail companyemail companyemailid officialemailid workemailid officeemail emailid email emailaddress",
  joinedOn: "dateofjoining joiningdate dateofjoin joindate datejoined doj joinedon hiredate dateofhire startdate",
  noticeFrom: "noticefrom noticestartdate noticedate resignationdate dateofresignation resignationsubmittedon resignedon",
  lastDay: "lastday lastworkingday lastworkingdate lwd exitdate dateofexit relievingdate dateofrelieving leavingdate dateofleaving separationdate terminationdate",
  leavingReason: "reasonforleaving leavingreason exitreason reasonofexit separationreason",
  status: "status employeestatus employmentstatus workingstatus",
  LEGAL_ENTITY: "legalentity legalentityname entity companyname groupcompany company",
  LOCATION: "location worklocation officelocation joblocation baselocation city branch branchname office",
  DEPARTMENT: "department departmentname dept businessunit",
  GRADE: "grade gradename band level joblevel payband",
  DESIGNATION: "designation jobtitle title designationname jobtitleprimary position",
  COST_CENTRE: "costcentre costcenter costcentername costcentrename costcentercode",
  // Someone's number says who the manager is for certain, an email nearly so, a name least.
  MANAGER: "reportingmanageremployeenumber reportingmanagerid reportingmanagercode reportingmanagerempid managerid manageremployeeid manageremployeenumber manageremployeeno reportingmanageremployeeno managercode directmanageremployeeid l1managerid reportingtoid"
    + " reportingmanageremail manageremail reportingtoemail directmanageremail l1manageremail reportingmanager reportingto manager managername reportingmanagername directmanager l1manager supervisor",
  EMPLOYMENT_TYPE: "employmenttype employeetype workertype typeofemployment employmentcategory employeecategory",
  personalEmail: "personalemail personalemailid privateemail", phone: "phone mobilephone mobile mobilenumber phonenumber personalmobile contactnumber personalmobilenumber mobileno",
  birthDate: "dateofbirth dob birthdate", address: "address currentaddress presentaddress permanentaddress residentialaddress",
  emergencyName: "emergencycontactname emergencycontact emergencyname", emergencyPhone: "emergencycontactnumber emergencycontactphone emergencyphone emergencynumber emergencycontactmobile",
  startsOn: "dateofthechange effectivedate effectivefrom startson changedate fromdate validfrom date from", reason: "reason changereason remarks comments event",
};

const SENSITIVE = new Set("salary ctc gross basic hra allowance allowances pay wage wages bonus stipend compensation remuneration bank account ifsc pan aadhaar aadhar adhaar uan pf epf esi esic passport tax tds".split(" "));
/** Pay, bank or government ID: we don't hold these, so such a column is never suggested and its values are never shown. */
export const isSensitive = (heading: string) =>
  heading.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).some((w) => SENSITIVE.has(w));

/** A number, PAN or address standing where a heading should be, as in a file without headings. We never keep these as headings. */
export const isValue = (heading: string) => /\d{4}|@/.test(heading.replace(/[\s,.\-/]/g, ""));

/** What a heading is saved under;the second column of the same name gets "#2". */
export function headingKeys(headings: string[]): string[] {
  const seen = new Map<string, number>();
  return headings.map((h) => {
    const k = wordKey(h);
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n > 1 ? `${k}#${n}` : k;
  });
}

/** One target or none for each heading. What HR matched last time comes first; "" there means they left it out. */
export function suggestColumns(headings: string[], kind: FileKind, saved: Record<string, string> = {}, rows: string[][] = []): (Target | null)[] {
  const out = headingKeys(headings).map((k): Target | null | undefined => (Object.hasOwn(saved, k) ? TARGETS[kind].find((t) => t === saved[k]) ?? null : undefined));
  // Names alone don't say who a manager is, so such a column is not suggested.
  const plain = headings.map((h, i) => (KNOWN.MANAGER!.split(" ").includes(squash(h)) && rows.some((r) => r[i]) && !rows.some((r) => /[\d@]/.test(r[i] ?? "")) ? "" : squash(h)));
  for (const target of TARGETS[kind]) {
    if (out.includes(target)) continue;
    for (const known of KNOWN[target]?.split(" ") ?? []) {
      const at = plain.findIndex((h, i) => h === known && out[i] === undefined && !isSensitive(headings[i]));
      if (at >= 0) { out[at] = target; break; }
    }
  }
  // A full name and its parts say the same thing twice.
  const parts = out.includes("firstName");
  return out.map((t) => (!t || (parts ? t === "name" : t === "middleName" || t === "lastName") ? null : t));
}

/** The sheet and row that look most like headings, among the first rows of each sheet. */
export function findHeadings(sheets: Sheets, kind: FileKind = "PEOPLE"): { sheet: number; row: number } {
  let best = { sheet: 0, row: sheets[0]?.rows[0]?.row ?? 1 }, most = 0;
  sheets.forEach((s, sheet) => s.rows.slice(0, 20).forEach((r) => {
    const n = suggestColumns(r.cells, kind).filter(Boolean).length;
    if (n > most) { most = n; best = { sheet, row: r.row }; }
  }));
  return best;
}

/* ------------------------------ Dates ------------------------------ */

export type Order = "dmy" | "mdy";
const MONTHS = "january february march april may june july august september october november december".split(" ");
const month = (w: string) => MONTHS.findIndex((m) => m.startsWith(w.toLowerCase())) + 1; // 0 is no month, and make() refuses it
const make = (y: number, m: number, d: number): Day | null => {
  const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDay(s) ? s : null;
};
const NUMERIC = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4}|\d{2})$/;
/** Nothing longer than 60 characters is a date, and the pattern is slow on a very long cell. */
const noTime = (s: string) => (s.length > 60 ? "" : s.trim()).replace(/[T\s]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*([ap]m)?\s*(z|[+-]\d{2}:?\d{2})?$/i, "");

/** A date as a file writes it, or null. `latest`: a two-digit year goes back a century when the date would be after this (default: ten years on). */
export function parseDay(text: string, order: Order | null, latest?: Day): Day | null {
  const s = noTime(text);
  const build = (y: string, m: number, d: number) => {
    if (y.length > 2) return make(Number(y), m, d);
    const day = make(2000 + Number(y), m, d);
    return day && day > (latest ?? addDays(new Date().toISOString().slice(0, 10), 3650)) ? make(1900 + Number(y), m, d) : day;
  };
  let x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (x) return build(x[1], Number(x[2]), Number(x[3]));
  x = /^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([a-z]{3,9})\.?,?[\s\-/.]+(\d{4}|\d{2})$/i.exec(s);
  if (x) return build(x[3], month(x[2]), Number(x[1]));
  x = /^([a-z]{3,9})\.?[\s\-/.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-/.]+(\d{4}|\d{2})$/i.exec(s);
  if (x) return build(x[3], month(x[1]), Number(x[2]));
  x = NUMERIC.exec(s);
  if (x) return order === "dmy" ? build(x[3], Number(x[2]), Number(x[1])) : order === "mdy" ? build(x[3], Number(x[1]), Number(x[2])) : null;
  if (/^\d{5}$/.test(s)) return addDays("1899-12-30", Number(s)); // a date Excel saved as its number
  return null;
}

/** What the dates themselves show: the order, "none" when none needs one, or null when it can't be told. */
export function dayOrder(values: string[]): Order | "none" | null {
  const found = values.flatMap((v) => { const x = NUMERIC.exec(noTime(v)); return x ? [[Number(x[1]), Number(x[2])]] : []; });
  if (!found.length) return "none";
  const [dayFirst, monthFirst] = [found.some(([a]) => a > 12), found.some(([, b]) => b > 12)];
  return dayFirst === monthFirst ? null : dayFirst ? "dmy" : "mdy";
}

/* ------------------------------ Words ------------------------------ */

const TYPES: Record<EmploymentType, string> = {
  PERMANENT: "permanent perm fte fulltime regular permanentemployee fulltimeemployee regularemployee", FIXED_TERM: "fixedterm fixedtermcontract fixedtermemployee temporary temp",
  INTERN: "intern internship trainee apprentice", CONTRACTOR: "contractor consultant contractual thirdparty freelancer",
};
const STATES: Record<Status, string> = {
  active: "active working confirmed probation onprobation inprobation employed current existing", notice: "notice onnotice noticeperiod servingnotice innoticeperiod",
  left: "left inactive exited relieved terminated separated absconded absconding retired exemployee former", joining: "joining notjoined yettojoin preboarding onboarding offered",
};
const known = <T extends string>(of: Record<T, string>, word: string) => (Object.keys(of) as T[]).find((k) => of[k].split(" ").includes(squash(word))) ?? null;
export const typeWord = (w: string) => known(TYPES, w);
export const statusWord = (w: string) => known(STATES, w);

/* ------------------------------ Rows ------------------------------ */

/** One row of the file, matched columns only. `bad` holds what could not be read. */
export type Rec = { row: number; cells: Partial<Record<Key, string>>; bad: string[] };
export type Match = { kind: FileKind; columns: (Target | null)[]; order: Order | null; same: Partial<Record<Field, string>>; today: Day };

const NEEDS: Partial<Record<Field, string>> = { LEGAL_ENTITY: "a legal entity", LOCATION: "a location", EMPLOYMENT_TYPE: "an employment type" };
const EMPTY = /^(-+|n\/?a|null|nil|none|0000-00-00|00\/00\/0000)$/i;
const NAMES: Target[] = ["name", "firstName", "middleName", "lastName"];
const EMPTY_NAME = /^(-+|n\/a|null)$/i; // Na and Nil are people's names
/** In past job changes an empty cell says nothing; this says "none from then on". */
export const NONE = /^none$/i;
/** The value in a message, except a private one: messages are kept with the check sheet. */
export const quote = (t: Target, value: string) => ((PRIVATE_KEYS as readonly Target[]).includes(t) ? "" : ` “${value.slice(0, 40)}”`);
/** Our own export puts a ' before what a spreadsheet would run as a formula; it comes off again here. */
const clean = (s: string) => s.replace(/^'(?=[=+\-@\t\r])/, "").trim();

/** Keeps the matched columns and lets go of everything else. Throws Unclear when HR has to settle something first. */
export function matchColumns(rows: SheetRow[], headingRow: number, m: Match): { rows: Rec[]; skipped: string[] } {
  const headings = rows.find((r) => r.row === headingRow)?.cells ?? [];
  const has = (t: Target) => m.columns.includes(t);
  for (const t of TARGETS[m.kind]) if (m.columns.filter((c) => c === t).length > 1) throw new Unclear(`Two columns are matched to ${KEY_LABEL[t].toLowerCase()}. Keep one.`);
  const pay = headings.find((h, i) => m.columns[i] && isSensitive(h));
  if (pay) throw new Unclear(`“${pay}” looks like pay, bank or ID details, which are never kept. Skip that column.`);
  if (!has("number")) throw new Unclear("Choose the column with the employee number.");
  if (m.kind === "PEOPLE") {
    if (!has("name") && !has("firstName")) throw new Unclear("Choose the column with the name.");
    if (has("name") && has("firstName")) throw new Unclear("Match either the full name or its parts, not both.");
    if (!has("joinedOn")) throw new Unclear("Choose the column with the joining date.");
    for (const f of ALWAYS) if (!has(f) && !m.same[f]) throw new Unclear(`Everyone needs ${NEEDS[f]}. Choose its column, or one value for everyone in this file.`);
  } else {
    if (!has("startsOn")) throw new Unclear("Choose the column with the date of the change.");
    if (!FIELDS.some(has)) throw new Unclear("Choose at least one column that says what changed, such as department.");
  }
  const data = rows.filter((r) => r.row > headingRow);
  if (!data.length) throw new Unclear("There are no rows below the headings.");
  const dates = m.columns.flatMap((t, i) => (t && DATES.includes(t) ? data.map((r) => r.cells[i] ?? "") : []));
  if (m.order === null && dayOrder(dates) !== "none") throw new Unclear("Say which comes first in this file’s dates: the day or the month.");

  const out = data.map((r) => {
    const cells: Partial<Record<Target, string>> = {};
    const bad: string[] = [];
    m.columns.forEach((t, i) => {
      if (!t) return;
      const text = clean(r.cells[i] ?? "");
      const value = (NAMES.includes(t) ? EMPTY_NAME : EMPTY).test(text) && !(m.kind === "HISTORY" && NONE.test(text)) ? "" : text;
      if (!value || !DATES.includes(t)) { cells[t] = value; return; }
      const day = parseDay(value, m.order, t === "birthDate" ? m.today : undefined);
      cells[t] = day ?? "";
      if (!day) bad.push(`${KEY_LABEL[t]}${quote(t, value)} is not a date we can read.`);
    });
    const { firstName, middleName, lastName, ...rest } = cells;
    if (firstName !== undefined) rest.name = [firstName, middleName, lastName].filter(Boolean).join(" ");
    for (const f of FIELDS) if (!has(f) && m.same[f]) rest[f] = m.same[f];
    return { row: r.row, cells: rest, bad };
  });
  return { rows: out, skipped: headings.filter((h, i) => h && !m.columns[i] && !isValue(h)) };
}
