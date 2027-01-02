import { readUpload } from "@/lib/offers/files";
import { offerUpload } from "@/lib/offers/http";
import { recordPaper } from "@/lib/offers/offers";
import { refuse, text } from "@/lib/people/form";

/** The signed copy of an offer accepted on paper, and why. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  return offerUpload(req, ["OFFERS"], async (v, actor, f) => {
    const file = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
    if ("error" in file) return refuse(file.error);
    await recordPaper(v, actor, params.id, Number(text(f, "revision", 9)), { file, note: text(f, "note", 500) });
    return params.id;
  });
}
