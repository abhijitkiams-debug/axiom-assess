/** Letters and documents: checked on the way in (offer-and-join, DESIGN section 5). Sealing is sealBytes in ../secrets. */
import { createHash } from "node:crypto";
import { safeFileName } from "../resume";
import { PdfError } from "./pdf";
import { inPdfWorker } from "./pdf-run";

export type FileType = "pdf" | "jpg" | "png";
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MIME: Record<FileType, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };
export type Checked = { bytes: Uint8Array; type: FileType; name: string; size: number; sha256: string };

const STARTS: [FileType, number[]][] = [["pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]], ["jpg", [0xff, 0xd8, 0xff]], ["png", [137, 80, 78, 71, 13, 10, 26, 10]]];
export const sniff = (b: Uint8Array): FileType | null => STARTS.find(([, s]) => s.every((x, i) => b[i] === x))?.[0] ?? null;

export const checked = (bytes: Uint8Array, type: FileType, name: string): Checked => {
  const base = safeFileName(name).slice(0, 110);
  return { bytes, type, name: base.toLowerCase().endsWith(`.${type}`) ? base : `${base}.${type}`, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
};

type Refusal = { error: string; status: number };
const tooBig: Refusal = { error: "The file is too large. The limit is 5 MB.", status: 400 };

/** A form with up to so many files in it, its size known before it is read. */
export async function readForm(req: Request, files = 1): Promise<FormData | Refusal> {
  const unread = { error: "Upload could not be read. Try again.", status: 411 };
  const len = Number(req.headers.get("content-length"));
  if (!Number.isFinite(len) || len <= 0) return unread;
  if (len > files * MAX_FILE_BYTES + 256 * 1024) return tooBig; // the rest is what was typed
  return (await req.formData().catch(() => null)) ?? { ...unread, status: 400 };
}

/** The uploaded file, its type taken from what it holds. */
export async function readUpload(file: FormDataEntryValue | null, allow: FileType[]): Promise<Checked | Refusal> {
  const wrong = { error: `Upload a ${allow.map((t) => t.toUpperCase()).join(", ").replace(/, ([^,]*)$/, " or $1")} file.`, status: 400 };
  if (!file || typeof file === "string") return wrong;
  if (file.size > MAX_FILE_BYTES) return tooBig;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniff(bytes);
  if (!type || !allow.includes(type)) return wrong;
  if (type === "pdf") {
    try { await inPdfWorker({ do: "check", bytes }); } catch (e) {
      if (e instanceof PdfError) return { error: e.message, status: 400 };
      throw e;
    }
  }
  return checked(bytes, type, file.name);
}
