import { makeLetterFor } from "@/lib/exit/letters";
import { makeAsked } from "@/lib/exit/requests";
import { readUpload } from "@/lib/offers/files";
import { letterFrom } from "@/lib/offers/form";
import { offerUpload } from "@/lib/offers/http";
import { addDocument } from "@/lib/people/documents";
import { day, refuse, text } from "@/lib/people/form";

/**
 * A letter for someone who is confirmed, promoted, leaves or needs one (`ask`: their own request), from a template or uploaded; or, with `what`, a document from before Axiom.
 * makeLetterFor and addDocument check that they are this HR's.
 */
export async function POST(req: Request) {
  return offerUpload(req, ["LETTERS"], async (v, _, f) => {
    const employeeId = text(f, "employeeId", 64);
    if (f.has("what")) {
      const x = { what: text(f, "what", 20), day: day(f, "day", "the day on the document"), name: text(f, "name", 80), seen: f.get("seen") === "1" };
      const file = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
      return "error" in file ? refuse(file.error) : addDocument(v, employeeId, { ...x, file });
    }
    const purpose = text(f, "purpose", 20);
    if (purpose !== "CONFIRMATION" && purpose !== "LEAVING" && purpose !== "GENERAL" && purpose !== "PROMOTION") return refuse("Choose what the letter is for.");
    const letter = await letterFrom(f, false), ask = text(f, "ask", 64);
    if (!letter || letter === "keep") return refuse("Choose a template or a PDF.");
    return ask ? makeAsked(v, ask, letter) : makeLetterFor(v, employeeId, purpose, letter, { forWhom: text(f, "forWhom", 500), promotedOn: text(f, "promotedOn", 40) });
  });
}
