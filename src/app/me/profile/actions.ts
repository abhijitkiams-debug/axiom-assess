"use server";
import { revalidatePath } from "next/cache";
import { audit, requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ProfileInput, fieldErrors, normalizeProfile } from "@/lib/profile";

export type ProfileResult = { ok?: boolean; message?: string; error?: string; fieldErrors?: Record<string, string> } | undefined;

/** FR-008: a candidate saves their own profile; the userId comes from the session, never the form. */
export async function saveProfile(_: ProfileResult, f: FormData): Promise<ProfileResult> {
  const u = await requireRole("CANDIDATE");
  let raw: unknown;
  try {
    raw = JSON.parse(String(f.get("profile") ?? ""));
  } catch {
    return { error: "Could not read the profile. Please try again." };
  }
  const parsed = ProfileInput.safeParse(raw);
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };
  const p = normalizeProfile(parsed.data);
  const data = { phone: p.phone || null, summary: p.summary, links: p.links, education: p.education, experience: p.experience, skills: p.skills };
  await prisma.candidateProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, ...data }, update: data });
  await audit(u.id, "profile.save", "profile", u.id, {});
  revalidatePath("/me/profile");
  return { ok: true, message: "Profile saved." };
}
