import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { refuse } from "@/lib/people/form";
import { savePhoto } from "@/lib/people/photo";

/** Someone's own photo. Whose it is comes from the session. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerFor(u));
  if (!v?.employeeId) return notFound();
  return upload(req, v, async (f) => {
    const file = await readUpload(f.get("file"), ["jpg"]);
    return "error" in file ? refuse(file.error) : savePhoto(v, file.bytes);
  }, { name: "photo", most: 20 });
}
