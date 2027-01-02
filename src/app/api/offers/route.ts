import { isId } from "@/lib/access";
import { findOffer } from "@/lib/offers/access";
import { offerInput } from "@/lib/offers/form";
import { offerUpload } from "@/lib/offers/http";
import { createOffer, revise, saveDraft } from "@/lib/offers/offers";
import { can } from "@/lib/offers/terms";
import { refuse, text } from "@/lib/people/form";

/** A new offer, a changed draft, or new terms for one that was approved, with its letter. */
export async function POST(req: Request) {
  return offerUpload(req, ["OFFERS", "SALARY"], async (v, actor, f) => {
    const id = text(f, "id", 200);
    if (!id) {
      const [candidateId, driveId] = [text(f, "candidate", 200), text(f, "drive", 200) || null];
      if (!isId(candidateId) || (driveId && !isId(driveId))) return refuse("Candidate not found. Reload the page.");
      return createOffer(v, actor, { candidateId, driveId }, await offerInput(v, f, false));
    }
    const o = await findOffer(v, id);
    if (!o) return refuse("Offer not found. Reload the page.");
    const change = can("edit", o.state) ? saveDraft : revise;
    await change(v, actor, id, Number(text(f, "revision", 9)), await offerInput(v, f, !!o.now.letterId && !o.now.letterInput));
    return id;
  });
}
