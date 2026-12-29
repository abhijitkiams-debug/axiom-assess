import { makeLetterFor } from "@/lib/exit/letters";
import { makeAsked } from "@/lib/exit/requests";
import { letterFrom } from "@/lib/offers/form";
import { offerUpload } from "@/lib/offers/http";
import { refuse, text } from "@/lib/people/form";

/** A letter for someone who is confirmed, leaves or needs one (`ask`: their own request), from a template or uploaded. makeLetterFor checks that they are this HR's. */
export async function POST(req: Request) {
  return offerUpload(req, async (v, _, f) => {
    const purpose = text(f, "purpose", 20);
    if (purpose !== "CONFIRMATION" && purpose !== "LEAVING" && purpose !== "GENERAL") return refuse("Choose what the letter is for.");
    const letter = await letterFrom(f, false), ask = text(f, "ask", 64);
    if (!letter || letter === "keep") return refuse("Choose a template or a PDF.");
    return ask ? makeAsked(v, ask, letter) : makeLetterFor(v, text(f, "employeeId", 64), purpose, letter, { forWhom: text(f, "forWhom", 500) });
  });
}
