"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "../console/actions";
import { withdrawProfile } from "@/lib/candidates/site";
import { clientIp } from "@/lib/client-ip";
import { choices, tell, throughLink, type Choices } from "@/lib/interview-times/mine";
import { withdraw } from "@/lib/openings/apply";
import { answerKeep, byLink } from "@/lib/openings/closing";
import { choosePassword } from "@/lib/openings/password";
import { rateLimit } from "@/lib/ratelimit";

/** Public: whoever applied chooses the password for the account the hiring plan made them (hiring-plan, DESIGN section 7). */
export async function setApplicantPassword(_: ActionResult, f: FormData): Promise<ActionResult> {
  const [slug, code, next] = [String(f.get("slug") ?? ""), String(f.get("code") ?? "").slice(0, 100), String(f.get("next") ?? "")];
  const busy = { error: "Too many tries. Wait an hour, then try again." };
  if (!(await rateLimit(`choose-ip:${clientIp(headers()) || "unknown"}`, 30, 60 * 60_000))) return busy;
  if (next !== String(f.get("confirm") ?? "")) return { error: "The passwords don’t match." };
  const said = await choosePassword(slug, code, next);
  if (said === "set") return { ok: true, message: "Password saved. Now sign in with the email you applied with." };
  if (said === "busy") return busy;
  return { error: said === "no" ? "This link can’t be used to choose a password. Reload the page to see where you stand." : said };
}

/** Public: whoever holds the status link says whether their details may be kept for another job (hiring-plan FR-A6). */
export async function keepMyDetails(_: ActionResult, f: FormData): Promise<ActionResult> {
  const [slug, code, yes] = [String(f.get("slug") ?? ""), String(f.get("code") ?? "").slice(0, 100), f.get("answer") === "yes"];
  if (!(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000))) return { error: "Too many tries. Wait a minute, then try again." };
  if (!(await byLink(slug, code, (w) => answerKeep(w, yes)))) return { error: "That can't be done any more. Reload the page to see where you stand." };
  revalidatePath("/c", "layout");
  return { ok: true, message: yes ? "Thank you. We’ll keep your details." : "Taken back." };
}

const tooMany = async () => !(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000));
const GONE = { error: "That can't be done any more. Reload the page to see where you stand." };

/** Public: whoever holds the link they got when they applied answers about that job's interview (hiring-plan FR-B3). */
export async function answerByLink(slug: string, code: string, id: string, input: unknown): Promise<ActionResult> {
  if (await tooMany()) return { error: "Too many tries. Wait a minute, then try again." };
  const done = await throughLink(String(slug), String(code).slice(0, 100), (who) => tell(who, String(id), input));
  revalidatePath("/c", "layout");
  return done ?? GONE;
}

export async function timesByLink(slug: string, code: string, id: string): Promise<Choices> {
  if (await tooMany()) return { error: "Too many tries. Wait a minute, then try again." };
  return (await throughLink(String(slug), String(code).slice(0, 100), (who) => choices(who, String(id)))) ?? GONE;
}

/** Public: whoever holds the status link may withdraw that application (openings FR-A7), or the profile they left (apply-page FR-5). */
export async function withdrawApplication(_: ActionResult, f: FormData): Promise<ActionResult> {
  const [slug, code] = [String(f.get("slug") ?? ""), String(f.get("code") ?? "").slice(0, 100)];
  if (!(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000))) return { error: "Too many tries. Wait a minute, then try again." };
  if (!(await withdrawProfile(slug, code)) && !(await withdraw(slug, code))) return { error: "That can't be done any more. Reload the page to see where you stand." };
  redirect(`/c/${encodeURIComponent(slug)}/jobs?withdrew=1`);
}
