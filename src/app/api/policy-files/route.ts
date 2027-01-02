import { readUpload } from "@/lib/offers/files";
import { offerUpload } from "@/lib/offers/http";
import { day, optionalDay, refuse, text } from "@/lib/people/form";
import { recordPaper, saveDraft } from "@/lib/policies/policies";

/** From HR: the draft of a policy, written or a PDF, or a copy someone signed on paper. The library checks what this HR user may do. */
export async function POST(req: Request) {
  return offerUpload(req, ["LETTERS"], async (v, _, f) => {
    if (f.get("what") === "paper") {
      const scan = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
      if ("error" in scan) return refuse(scan.error);
      await recordPaper(v, text(f, "employeeId", 64), text(f, "versionId", 64), day(f, "on", "the day they signed"), scan);
      return "recorded";
    }
    const id = text(f, "id", 64) || null, given = f.get("file"), chosen = given instanceof File && given.size > 0;
    const file = f.get("from") !== "file" ? undefined : chosen ? await readUpload(given, ["pdf"]) : "keep";
    if (typeof file === "object" && "error" in file) return refuse(file.error);
    const mustAccept = f.get("mustAccept") === "1";
    return saveDraft(v, id, id ? null : { name: text(f, "name", 200), groupId: text(f, "groupId", 64) || null }, {
      body: text(f, "body", 200_000), startsOn: day(f, "startsOn", "the day it starts"), reviewOn: optionalDay(f, "reviewOn", "the day to look at it again"),
      mustAccept, days: mustAccept ? Number(text(f, "days", 4)) : 14, again: f.get("again") === "1", file,
    });
  }, { name: "policy-upload", most: 200 }); // a stack of signed copies takes one upload each
}
