import { z } from "zod";

/** FR-008: candidate profile fields. Pure: shared by the server action, the page and the client form. */
const year = z.number().int().min(1950).max(2100).optional();

const link = z
  .string()
  .trim()
  .max(200)
  .refine((s) => {
    try {
      const u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Enter a full http(s) link, e.g. https://github.com/you");

export const ProfileInput = z.object({
  phone: z.string().trim().refine((s) => s === "" || /^\+?[0-9][0-9 -]{5,18}$/.test(s), "Enter a valid phone number"),
  links: z.array(link).max(5),
  education: z
    .array(
      z.object({
        institution: z.string().trim().min(1, "Required").max(120),
        degree: z.string().trim().max(80),
        field: z.string().trim().max(80),
        startYear: year,
        endYear: year,
        score: z.string().trim().max(20),
      }),
    )
    .max(5),
  experience: z
    .array(
      z.object({
        organisation: z.string().trim().min(1, "Required").max(120),
        title: z.string().trim().max(80),
        start: z.string().trim().max(20),
        end: z.string().trim().max(20),
        description: z.string().trim().max(1000),
      }),
    )
    .max(10),
  skills: z.array(z.string().trim().min(1).max(40)).max(50),
  summary: z.string().trim().max(1000),
});
export type Profile = z.infer<typeof ProfileInput>;

export const EMPTY_PROFILE: Profile = { phone: "", links: [], education: [], experience: [], skills: [], summary: "" };

/** Trims every string (zod already trims on parse; this covers unparsed input) and dedupes skills case-insensitively, keeping the first spelling. */
export function normalizeProfile(p: Profile): Profile {
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const s of p.skills.map((x) => x.trim()).filter(Boolean)) {
    const k = s.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      skills.push(s);
    }
  }
  const t = (s: string) => s.trim();
  return {
    phone: t(p.phone),
    links: p.links.map(t),
    education: p.education.map((e) => ({ ...e, institution: t(e.institution), degree: t(e.degree), field: t(e.field), score: t(e.score) })),
    experience: p.experience.map((e) => ({ ...e, organisation: t(e.organisation), title: t(e.title), start: t(e.start), end: t(e.end), description: t(e.description) })),
    skills,
    summary: t(p.summary),
  };
}

/** Zod issues to `{ "education.0.institution": "Required" }`; the first message per path wins. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".");
    if (!(k in out)) out[k] = i.message;
  }
  return out;
}
