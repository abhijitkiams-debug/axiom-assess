"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "../console/actions";
import { clientIp } from "@/lib/client-ip";
import { withdraw } from "@/lib/openings/apply";
import { rateLimit } from "@/lib/ratelimit";

/** Public: whoever holds the status link may withdraw that application (openings FR-A7). */
export async function withdrawApplication(_: ActionResult, f: FormData): Promise<ActionResult> {
  const [slug, code] = [String(f.get("slug") ?? ""), String(f.get("code") ?? "").slice(0, 100)];
  if (!(await rateLimit(`status:${clientIp(headers()) || "unknown"}`, 60, 60_000))) return { error: "Too many tries. Wait a minute, then try again." };
  if (!(await withdraw(slug, code))) return { error: "That can't be done any more. Reload the page to see where you stand." };
  redirect(`/c/${encodeURIComponent(slug)}/jobs?withdrew=1`);
}
