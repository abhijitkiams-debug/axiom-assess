import { revalidatePath } from "next/cache";
import { CONSOLE_ROLES } from "@/lib/access";
import { apiUser } from "@/lib/auth";
import { ask, MOST_FILES, say } from "@/lib/desks/questions";
import { readUpload, type Checked } from "@/lib/offers/files";
import { notFound, upload } from "@/lib/offers/http";
import { viewerFor } from "@/lib/people/access";
import { refuse, text } from "@/lib/people/form";

/** A new question for a desk, or something said on one (`id`), with its files. Who may is for lib/desks/questions; to anyone without a record or a desk the address doesn't exist. */
export async function POST(req: Request) {
  const u = await apiUser(...CONSOLE_ROLES, "CANDIDATE", "EMPLOYEE");
  const v = u && (await viewerFor(u));
  if (!v || (!v.employeeId && v.scope !== "all")) return notFound();
  return upload(req, v, async (f) => {
    const sent = f.getAll("file").filter((x) => typeof x !== "string" && x.size > 0), files: Checked[] = [];
    if (sent.length > MOST_FILES) refuse(`Add up to ${MOST_FILES} files at a time.`);
    for (const x of sent) { const file = await readUpload(x, ["pdf", "jpg", "png"]); files.push("error" in file ? refuse(file.error) : file); }
    let id = text(f, "id", 64);
    if (id) {
      const then = text(f, "then", 10);
      await say(v, id, { text: text(f, "text", 11_000), note: f.get("note") === "1", then: then === "WAIT" || then === "CLOSE" ? then : undefined, seq: Number(text(f, "seq", 9)) || 0 }, files);
    } else id = await ask(v, { kindId: text(f, "kindId", 64), subject: text(f, "subject", 300), text: text(f, "text", 11_000), private: f.get("private") === "1", formKey: text(f, "formKey", 64) }, files);
    for (const path of ["/console", "/my"]) revalidatePath(path, "layout");
    return id;
  }, { name: "help", most: 60, files: MOST_FILES });
}
