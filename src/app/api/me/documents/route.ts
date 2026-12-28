import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { addDocument, myJoining } from "@/lib/offers/joining";
import { viewerFor } from "@/lib/people/access";
import { refuse, text } from "@/lib/people/form";

/** A document from someone who accepted an offer or joined on one. To anyone else the address doesn't exist, and nothing they sent is read. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerFor(u));
  const j = v && (await myJoining(v));
  if (!j) return notFound();
  return upload(req, v, async (f) => {
    const file = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
    if ("error" in file) return refuse(file.error);
    await addDocument(v, j.offerId, text(f, "ask", 64), file, text(f, "replaces", 64) || undefined);
    return j.offerId;
  });
}
