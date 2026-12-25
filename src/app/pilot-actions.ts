"use server";
// Public: the landing page's "Run a free pilot" form (specs/features/landing-pilot).
import { headers } from "next/headers";
import { sys } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/client-ip";
import { PILOT_LIMIT, parsePilot, type PilotField } from "@/lib/pilot";

export type PilotState =
  | undefined
  | { ok: true; name: string }
  | { ok?: false; errors?: Partial<Record<PilotField, string>>; error?: string; values: Record<string, string> };

const FIELDS = ["name", "email", "organisation", "orgType", "size", "note"] as const;

export async function submitPilotRequest(_prev: PilotState, form: FormData): Promise<PilotState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(form.get(k) ?? "")]));
  // Honeypot: people never see this field; bots fill it. Look like success, store nothing.
  if (String(form.get("website") ?? "")) return { ok: true, name: values.name.split(" ")[0] || "there" };

  const r = parsePilot(values);
  if ("errors" in r) return { errors: r.errors, values };
  // Counted after validation, so fixing a typo never uses up a try.
  const ip = clientIp(headers()) || "unknown";
  if (!await rateLimit(`pilot:${ip}`, PILOT_LIMIT.n, PILOT_LIMIT.windowMs)) return { error: "You've sent a few already. Try again in an hour.", values };
  try {
    await sys.pilotRequest.createMany({ data: r.data }); // createMany: visitors may add a request but not read it back
  } catch {
    return { error: "That didn't go through. Try again in a moment.", values };
  }
  return { ok: true, name: r.data.name.split(" ")[0] };
}
