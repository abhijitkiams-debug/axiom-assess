import { makeLetterFor } from "@/lib/exit/letters";
import { letterFrom } from "@/lib/offers/form";
import { offerUpload } from "@/lib/offers/http";
import { refuse, text } from "@/lib/people/form";

/** A letter for someone who is confirmed or leaves, from a template or uploaded. makeLetterFor checks that they are this HR's. */
export async function POST(req: Request) {
  return offerUpload(req, async (v, _, f) => {
    const purpose = text(f, "purpose", 20);
    if (purpose !== "CONFIRMATION" && purpose !== "LEAVING") return refuse("Choose what the letter is for.");
    const letter = await letterFrom(f, false);
    if (!letter || letter === "keep") return refuse("Choose a template or a PDF.");
    return makeLetterFor(v, text(f, "employeeId", 64), purpose, letter);
  });
}
