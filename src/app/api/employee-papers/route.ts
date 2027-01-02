import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { readUpload } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { optionalDay, refuse, text } from "@/lib/people/form";
import { readable } from "@/lib/people/paper-checks";
import { addStaffPaper } from "@/lib/people/papers";

/** One paper of an employee, sent by them or by HR (employee-profile FR-9). addStaffPaper decides whose it may be. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  if (!u) return notFound();
  return upload(req, await viewerFor(u), async (f) => {
    const sent = await readUpload(f.get("file"), ["pdf", "jpg"]), file = "error" in sent ? sent : readable(sent);
    if ("error" in file) return refuse(file.error);
    return addStaffPaper(u, text(f, "id", 64), {
      askId: text(f, "ask", 64), file, pan: text(f, "pan", 20), last4: text(f, "last4", 20),
      issuedOn: optionalDay(f, "issuedOn", "the day it was issued"), expiresOn: optionalDay(f, "expiresOn", "the day it expires"),
    });
  }, { name: "employee-papers", most: 60 });
}
