import { apiAccess } from "@/lib/auth";
import { CALENDAR_ROLES } from "@/lib/calendar-server";
import { proofFor, saveProof } from "@/lib/interview-proof";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { refuse } from "@/lib/people/form";
import { picture } from "@/lib/people/photo-response";

/** The picture of one interview (hiring-plan FR-A1). proofFor and saveProof decide who. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const u = await apiAccess("INTERVIEWS", "SEE", ...CALENDAR_ROLES);
  const bytes = u && (await proofFor(u, params.id));
  return bytes ? picture(bytes) : notFound();
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const u = await apiAccess("INTERVIEWS", "SEE", ...CALENDAR_ROLES);
  if (!u) return notFound();
  return upload(req, await viewerFor(u), async (f) => {
    const file = await readUpload(f.get("file"), ["jpg"]);
    return "error" in file ? refuse(file.error) : saveProof(u, params.id, file.bytes);
  }, { name: "interview-proof", most: 20 });
}
