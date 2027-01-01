/** People of a mandate who hand in papers. Inside a company's lock (asHome). The PAN and Aadhaar numbers are made up. */
import { prisma } from "../../src/lib/db";
import { readable, type Upload } from "../../src/lib/field/papers";
import { savePaperWords, switchPapers } from "../../src/lib/field/paper-list";
import { checked } from "../../src/lib/offers/files";
import type { SessionUser } from "../../src/lib/session";
import { JPEG } from "../fixtures/photo";
import { mandate, passed, someone } from "./field";

export const DAY = "2026-12-25", ADMIN = { id: "admin", today: DAY };
export const WORDS = "I agree that Acme may keep the papers I send here.";
/** Passes Aadhaar's check digit, and belongs to nobody: real ones never begin with 1, so this one is only for what searches. */
export const AADHAAR = "234567890124";
export const as = (id: string, role: string): SessionUser => ({ id, role, name: id, email: null, collegeId: null, companyId: "home" }) as SessionUser;
export const HR = as("hema", "HR"), RAVI = as("ravi", "RECRUITER"), SARA = as("sara", "RECRUITER"), BOSS = as("admin", "SUPER_ADMIN");
export const papersOn = async () => { await savePaperWords(ADMIN, { text: WORDS, months: 12 }); await switchPapers(ADMIN, true); };
/** Past both rounds of a mandate, so it is time for their papers. Returns the mandate and the account; the application is `<who>a`. */
export async function chosen(x: Parameters<typeof mandate>[0] = {}, at = "2026-12-24T06:00:00Z") {
  const k = await mandate(x), who = await someone(k, { moved: "2026-12-22T06:00:00Z" });
  await passed(`${k}r1`, who, at); await passed(`${k}r2`, who, at);
  return { k, who, app: `${who}a`, me: as(who, "CANDIDATE") };
}
export const jpg = (bytes: Uint8Array = JPEG): Upload["file"] => { const f = readable(checked(bytes, "jpg", "x.jpg")); if ("error" in f) throw new Error(f.error); return f; };
export const kept = async (app: string) => (await prisma.paper.findMany({ where: { applicationId: app }, orderBy: [{ askId: "asc" }, { addedAt: "asc" }], select: { askId: true, state: true } })).map((p) => `${p.askId} ${p.state}`);
