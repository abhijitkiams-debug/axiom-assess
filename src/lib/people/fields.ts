/** Names and dates for employees. Pure, so pages in the browser may use it too. A Day is a calendar date, "2027-01-31", with no time zone. */
export type Day = string;

export const KINDS = ["LEGAL_ENTITY", "LOCATION", "DEPARTMENT", "GRADE", "DESIGNATION", "COST_CENTRE"] as const;
export type Kind = (typeof KINDS)[number];
export const FIELDS = [...KINDS, "MANAGER", "EMPLOYMENT_TYPE"] as const;
export type Field = (typeof FIELDS)[number];
/** What everyone has. The first two also decide which HR user looks after them. */
export const ALWAYS: Field[] = ["LEGAL_ENTITY", "LOCATION", "EMPLOYMENT_TYPE"];
/** What a promotion moves: one of these, or both. */
export const PROMOTABLE: Field[] = ["DESIGNATION", "GRADE"];

export const FIELD_LABEL: Record<Field, string> = {
  LEGAL_ENTITY: "Legal entity", LOCATION: "Location", DEPARTMENT: "Department", GRADE: "Grade", DESIGNATION: "Designation", COST_CENTRE: "Cost centre",
  MANAGER: "Manager", EMPLOYMENT_TYPE: "Employment type",
};
export const KIND_PLURAL: Record<Kind, string> = {
  LEGAL_ENTITY: "Legal entities", LOCATION: "Locations", DEPARTMENT: "Departments", GRADE: "Grades", DESIGNATION: "Designations", COST_CENTRE: "Cost centres",
};
export const TYPE_LABEL = { PERMANENT: "Permanent", FIXED_TERM: "Fixed term", INTERN: "Intern", CONTRACTOR: "Contractor" } as const;
export type EmploymentType = keyof typeof TYPE_LABEL;
export const STATUS_LABEL = { joining: "Joining", active: "Active", notice: "On notice", left: "Left" } as const;
export type Status = keyof typeof STATUS_LABEL;

export const NUMBER_RULE = /^[\p{L}\p{N}][\p{L}\p{N} ._/-]*$/u;

/** The column of employees_as_of() that holds each field. */
export const COLUMN = {
  LEGAL_ENTITY: "entityId", LOCATION: "locationId", DEPARTMENT: "departmentId", GRADE: "gradeId", DESIGNATION: "designationId", COST_CENTRE: "costCentreId",
  MANAGER: "managerId", EMPLOYMENT_TYPE: "employmentType",
} as const satisfies Record<Field, string>;

export const isKind = (x: unknown): x is Kind => (KINDS as readonly unknown[]).includes(x);

export const toDay = (d: Date): Day => d.toISOString().slice(0, 10);
export const isDay = (x: unknown): x is Day => {
  if (typeof x !== "string" || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(x)) return false;
  const d = new Date(x);
  return !Number.isNaN(d.getTime()) && toDay(d) === x; // refuses 2027-02-30
};
export const addDays = (day: Day, n: number): Day => toDay(new Date(Date.parse(day) + n * 86_400_000));
export const todayIn = (timeZone: string, now = new Date()): Day => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
/** Has their last day passed? The same rule as `status` in employees_as_of(), for the check on every click; a test holds them to each other. */
export function hasLeft(periods: { joinedOn: Date; lastDay: Date | null }[], today: Day): boolean {
  const inOrder = [...periods].sort((a, b) => +a.joinedOn - +b.joinedOn);
  const p = inOrder.filter((x) => toDay(x.joinedOn) <= today).at(-1) ?? inOrder[0];
  return !!p && toDay(p.joinedOn) <= today && !!p.lastDay && toDay(p.lastDay) < today;
}
/** What was so before now, oldest first: each entry held until its day. Kept beside a value that has to be known for past days too. */
export type Past<T> = (T & { until: Day })[];
export const onDay = <T>(is: T, past: Past<T>, day: Day): T => past.find((p) => day < p.until) ?? is;
/** `past` once `was` ends today. What came and went within one day never held. */
export const ended = <T>(past: Past<T>, was: T, today: Day): Past<T> => (past.at(-1)?.until === today ? past : [...past, { ...was, until: today }]);
export const weekday =(day: Day) => new Date(day).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); // one for all: making one takes longer than using it a hundred times
export const showDay = (day: Day | null | undefined) => {
  if (!day) return "—";
  const d = new Date(day);
  return Number.isNaN(+d) ? "Invalid Date" : DAY.format(d); // as toLocaleDateString says it; format() would stop the page
};
