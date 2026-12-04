// Pilot requests from the public landing page (specs/features/landing-pilot). Pure, no DB.
import { z } from "zod";

export const ORG_TYPES = ["COMPANY", "COLLEGE", "SCHOOL", "OTHER"] as const;
export type OrgType = (typeof ORG_TYPES)[number];
export const ORG_LABEL: Record<OrgType, string> = { COMPANY: "Company", COLLEGE: "College", SCHOOL: "School", OTHER: "Other" };
export const PILOT_LIMIT = { n: 5, windowMs: 3_600_000 };

const optional = (max: number, msg: string) =>
  z.string().trim().max(max, msg).optional().transform((v) => (v ? v : undefined));

const Pilot = z.object({
  name: z.string().trim().min(2, "Add your name.").max(100, "Keep your name under 100 characters."),
  email: z.string().trim().max(200, "That email is too long.").email("Check your email address."),
  organisation: z.string().trim().min(2, "Add your organisation.").max(150, "Keep this under 150 characters."),
  orgType: z.enum(ORG_TYPES, { errorMap: () => ({ message: "Choose one." }) }),
  size: optional(50, "Keep this under 50 characters."),
  note: optional(1000, "Keep your note under 1,000 characters."),
});
export type PilotInput = z.output<typeof Pilot>;
export type PilotField = keyof PilotInput;

export function parsePilot(fields: Record<string, unknown>): { data: PilotInput } | { errors: Partial<Record<PilotField, string>> } {
  const r = Pilot.safeParse(fields);
  if (r.success) return { data: r.data };
  const errors: Partial<Record<PilotField, string>> = {};
  for (const i of r.error.issues) {
    const k = i.path[0] as PilotField;
    errors[k] ??= i.message;
  }
  return { errors };
}
