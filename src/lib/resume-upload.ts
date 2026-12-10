import { createHash } from "node:crypto";
import { MAX_RESUME_BYTES, safeFileName, sniffResume, withExtension, type ResumeKind } from "@/lib/resume";

const MULTIPART_OVERHEAD = 64 * 1024;
const TOO_BIG = "The file is too large. The limit is 5 MB.";
const WRONG_TYPE = "Upload a PDF or Word (.docx) file.";

export type ResumeData = { data: Buffer; kind: ResumeKind; name: string; size: number; sha256: string; uploadedAt: Date };

/** Shared by the candidate's own upload and HR's (hiring-drives Part 1): size bound before reading, type sniffed from bytes. */
export async function readResumeUpload(req: Request): Promise<{ data: ResumeData; bytes: Uint8Array } | { error: string; status: number }> {
  // Required, so the body is bounded before it is read (Node stops reading at Content-Length); browsers always send it for FormData.
  const len = Number(req.headers.get("content-length"));
  if (!Number.isFinite(len) || len <= 0) return { error: "Upload could not be read. Try again.", status: 411 };
  if (len > MAX_RESUME_BYTES + MULTIPART_OVERHEAD) return { error: TOO_BIG, status: 400 };
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string" || file.size < 1) return { error: WRONG_TYPE, status: 400 };
  if (file.size > MAX_RESUME_BYTES) return { error: TOO_BIG, status: 400 };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = await sniffResume(bytes);
  if (!kind) return { error: WRONG_TYPE, status: 400 };
  return { bytes, data: { data: Buffer.from(bytes), kind, name: withExtension(safeFileName(file.name), kind), size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), uploadedAt: new Date() } };
}
