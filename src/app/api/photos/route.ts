import { CONSOLE_ROLES, HIRING_ROLES } from "@/lib/access";
import { apiAccess, apiUser } from "@/lib/auth";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { refuse } from "@/lib/people/form";
import { savePhoto } from "@/lib/people/photo";

/** Someone's own photo: whose it is comes from the session. With `of`, somebody's whom HR looks after (employee-profile FR-6). */
export async function POST(req: Request) {
  const of = new URL(req.url).searchParams.get("of") ?? undefined;
  const u = await (of === undefined ? apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE") : apiAccess("EMPLOYEES", "MANAGE", ...HIRING_ROLES));
  const v = u && (await viewerFor(u, undefined, of === undefined ? undefined : "EMPLOYEES"));
  if (!v || !(of === undefined ? v.employeeId : v.scope)) return notFound();
  return upload(req, v, async (f) => {
    const file = await readUpload(f.get("file"), ["jpg"]);
    return "error" in file ? refuse(file.error) : savePhoto(v, file.bytes, of);
  }, { name: "photo", most: 20 });
}
