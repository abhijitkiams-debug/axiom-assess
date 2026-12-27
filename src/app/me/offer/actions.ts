"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/app/console/actions";
import { requireRole } from "@/lib/auth";
import { accept, decline } from "@/lib/offers/offers";
import { companyToday } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import type { Day } from "@/lib/people/fields";
import { text } from "@/lib/people/form";

/** The person's own offer. src/lib/offers finds it by who they are, so another's id is no different from none. */
async function answer(f: FormData, work: (candidateId: string, id: string, version: number, today: Day) => Promise<void>): Promise<ActionResult> {
  const u = await requireRole("CANDIDATE");
  try {
    await work(u.id, text(f, "id", 200), Number(text(f, "version", 9)), await companyToday());
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
  revalidatePath("/me", "layout");
  return { ok: true, message: "Saved." };
}

const PNG = "data:image/png;base64,";
export async function acceptOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(f, (me, id, version, today) => {
    const drawn = text(f, "drawn", 100_000); // a picture of a signature; what is in it is checked before it is used
    const password = String(f.get("password") ?? "").slice(0, 200); // as typed, spaces and all
    return accept(me, id, version, { typedName: text(f, "typedName", 200), password, drawn: drawn.startsWith(PNG) ? new Uint8Array(Buffer.from(drawn.slice(PNG.length), "base64")) : undefined }, today);
  });
}
export async function declineOffer(_: ActionResult, f: FormData): Promise<ActionResult> {
  return answer(f, (me, id, version, today) => decline(me, id, version, { reason: text(f, "reason", 40), note: text(f, "note", 1000) }, today));
}
