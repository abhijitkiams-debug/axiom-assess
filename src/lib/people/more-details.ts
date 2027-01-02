/** The further private details a company may switch on (employee-profile FR-13). Pure: the form needs them as well. None is asked for until then, and none is required. */
export const MORE = {
  gender: { label: "Gender", choices: ["Woman", "Man", "Another", "Prefer not to say"] },
  maritalStatus: { label: "Marital status", choices: ["Single", "Married", "Divorced", "Widowed", "Prefer not to say"] },
  relative: { label: "Father’s or spouse’s name" },
  nationality: { label: "Nationality" },
  bloodGroup: { label: "Blood group", choices: ["A+", "A−", "B+", "B−", "AB+", "AB−", "O+", "O−"] },
  nominee: { label: "Nominee for benefits", hint: "Their name, and how you are related." },
} as const satisfies Record<string, { label: string; choices?: readonly string[]; hint?: string }>;
export type MoreKey = keyof typeof MORE;
export const MORE_KEYS = Object.keys(MORE) as MoreKey[];
export type More = Partial<Record<MoreKey, string>>;
