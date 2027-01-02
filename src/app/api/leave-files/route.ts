import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { addLeaveFile } from "@/lib/leave/files";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerWith } from "@/lib/people/access";
import { refuse, text } from "@/lib/people/form";

/** A document for a leave request, from its person or HR. To anyone who is neither, the address doesn't exist, and nothing they sent is read. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerWith(u, "TIME"));
  if (!v || (!v.employeeId && !v.scope)) return notFound();
  return upload(req, v, async (f) => {
    const file = await readUpload(f.get("file"), ["pdf", "jpg", "png"]);
    return "error" in file ? refuse(file.error) : addLeaveFile(v, text(f, "ask", 64), file);
  });
}
