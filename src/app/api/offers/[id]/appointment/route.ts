import { readUpload } from "@/lib/offers/files";
import { letterFrom } from "@/lib/offers/form";
import { offerUpload } from "@/lib/offers/http";
import { recordAppointment, setAppointment } from "@/lib/offers/joining";
import { refuse, text } from "@/lib/people/form";

/** An appointment letter to sign, or with `signed` the copy signed on paper. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return offerUpload(req, ["JOINING", "SALARY"], async (v, _, f) => {
    const revision = Number(text(f, "revision", 9));
    if (f.get("signed") === "1") {
      const file = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
      if ("error" in file) return refuse(file.error);
      await recordAppointment(v, params.id, revision, file);
      return params.id;
    }
    const letter = await letterFrom(f, false);
    if (!letter || letter === "keep") return refuse("Choose a template or a PDF.");
    await setAppointment(v, params.id, revision, letter);
    return params.id;
  });
}
