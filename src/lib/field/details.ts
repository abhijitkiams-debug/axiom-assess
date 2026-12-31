/** What is kept about someone in a mandate, in words (FR-A5). Pure, so the form in the browser uses it too. */
export const EDUCATION = { BELOW_10: "Below class 10", CLASS_10: "Class 10", CLASS_12: "Class 12", DIPLOMA: "Diploma or ITI", GRADUATE: "Graduate", POSTGRADUATE: "Postgraduate" } as const;
export const DRA = { NONE: "Not certified", TRAINING: "In training, or waiting for the exam", CERTIFIED: "Certified" } as const;
export const ORG_TYPE = { BANK: "Bank", NBFC: "NBFC", AGENCY: "Agency", FINTECH: "Fintech", OTHER: "Other" } as const;
export const EXPERIENCE = { EARLY: "Early buckets (1 to 30 days)", MIDDLE: "Middle buckets (31 to 90 days)", NPA: "NPA (over 90 days)", WRITE_OFF: "Write-off", NONE: "None yet" } as const;

/** Name, phone and email are always required: the person signs with the email and is found again by the phone. */
export const ALWAYS_REQUIRED = ["name", "phone", "email"] as const;
export const MAY_REQUIRE = {
  state: "State", city: "City", birthDate: "Date of birth", education: "Highest education", dra: "DRA certificate", monthsAll: "Years of experience", monthsCollections: "Years in collections",
  lastOrg: "Last organisation and its type", salary: "Last salary", experience: "Main experience",
} as const;
export type MayRequire = keyof typeof MAY_REQUIRE;
export type DetailKey = (typeof ALWAYS_REQUIRED)[number] | MayRequire;
export const DETAIL_LABEL: Record<DetailKey, string> = { name: "Name", phone: "Phone", email: "Email", ...MAY_REQUIRE };
/** Inside a sentence: "highest education, DRA certificate". */
export const listed = (keys: readonly DetailKey[]) => keys.map((k) => (k === "dra" ? DETAIL_LABEL.dra : DETAIL_LABEL[k].toLowerCase())).join(", ");

export type Details = {
  name: string; phone: string | null; email: string | null; stateId: string | null; city: string | null; birthDate: string | null; education: string | null; dra: string | null; draNumber: string | null;
  monthsAll: number | null; monthsCollections: number | null; lastOrg: string | null; lastOrgType: string | null; experience: string | null; hasSalary: boolean;
};
const there = (d: Details, k: DetailKey): boolean =>
  k === "state" ? !!d.stateId : k === "lastOrg" ? !!d.lastOrg && !!d.lastOrgType : k === "salary" ? d.hasSalary : k === "monthsAll" || k === "monthsCollections" ? d[k] !== null : !!d[k];
/** What still keeps them in Sourcing. `excepted`: what HR let go for today. */
export const missing = (d: Details, required: DetailKey[], excepted: ReadonlySet<string> = new Set()): DetailKey[] => required.filter((k) => !there(d, k) && !excepted.has(`FIELD:${k}`));
