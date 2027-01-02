import { CATEGORIES, CATEGORY_LABEL } from "./bank/types";

/** Assessment results CSV header (FR-031a). Pinned by tests: results export carries no comment data. */
export const exportHeader = (subjects: { name: string }[]) => [
  "Rank", "Name", "Login ID", "Email", "Roll number", "Organisation", "Branch", "Batch", "Correct", "Total", "Accuracy %", "IQ", "Norm percentile", "Cohort percentile",
  ...subjects.flatMap((s) => [`${s.name} score`, `${s.name} %`, `${s.name} pass`]),
  ...(subjects.length ? ["Overall"] : []),
  "Integrity", "Violations", "Status", "Started", "Submitted", "Certificate",
  ...CATEGORIES.map((c) => `${CATEGORY_LABEL[c]} %`),
];
