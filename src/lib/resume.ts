/**
 * Resume file checks and text extraction (ADR-004). Pure: no server-only, prisma or auth imports,
 * so node:test can import it. Every input here is an untrusted upload.
 */
import JSZip from "jszip";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_TEXT = 20_000;
export const MAX_DOCX_XML_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 1_000;
const PDF_TIMEOUT_MS = 15_000;
const DOC_XML = "word/document.xml";

export type ResumeKind = "pdf" | "docx";

export const RESUME_MIME: Record<ResumeKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Text could not be read (encrypted, corrupt, oversized or too slow). The message is safe to show. */
export class ResumeTextError extends Error {}

const startsWith = (b: Uint8Array, sig: string) => b.length >= sig.length && [...sig].every((c, i) => b[i] === c.charCodeAt(0));

/** Opens a DOCX zip without inflating anything; null if it is not a zip, has too many entries or no document.xml. */
async function openDocx(b: Uint8Array): Promise<JSZip.JSZipObject | null> {
  if (!startsWith(b, "PK\x03\x04")) return null;
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(b); } catch { return null; }
  if (Object.keys(zip.files).length > MAX_ZIP_ENTRIES) return null;
  const f = zip.file(DOC_XML);
  return f && !f.dir ? f : null;
}

/** Content sniffing; the file name and client MIME type are never trusted. */
export async function sniffResume(b: Uint8Array): Promise<ResumeKind | null> {
  if (startsWith(b, "%PDF-")) return "pdf";
  return (await openDocx(b)) ? "docx" : null;
}

/** Collapses runs of spaces within lines and blank lines between them, then caps the length. */
function tidy(s: string, most: number): string {
  return s.replace(/[^\S\n]+/g, " ").replace(/ ?\n[\s]*/g, "\n").trim().slice(0, most);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e] ?? m;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
  });
}

/** Inflates document.xml, refusing on the declared size first and again on the bytes actually produced (headers can lie). */
async function readDocXml(f: JSZip.JSZipObject): Promise<string> {
  const declared = (f as unknown as { _data?: { uncompressedSize?: unknown } })._data?.uncompressedSize;
  if (typeof declared !== "number" || !(declared >= 0) || declared > MAX_DOCX_XML_BYTES) throw new ResumeTextError("This Word file is too large to read.");
  const stream = (f as unknown as { internalStream(t: "uint8array"): JSZip.JSZipStreamHelper<Uint8Array> }).internalStream("uint8array");
  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const parts: Uint8Array[] = [];
    let total = 0;
    stream
      .on("data", (chunk) => {
        total += chunk.length;
        if (total > MAX_DOCX_XML_BYTES) { stream.pause(); reject(new ResumeTextError("This Word file is too large to read.")); return; }
        parts.push(chunk);
      })
      .on("error", () => reject(new ResumeTextError("This Word file could not be read.")))
      .on("end", () => resolve(Buffer.concat(parts)))
      .resume();
  });
  return new TextDecoder("utf-8").decode(bytes);
}

async function docxText(b: Uint8Array, most: number): Promise<string> {
  const f = await openDocx(b);
  if (!f) throw new ResumeTextError("This Word file could not be read.");
  const xml = await readDocXml(f);
  let out = "";
  // Every quantifier stops at "<", so a failed match never rescans past the next tag (no quadratic backtracking).
  for (const m of xml.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<\/w:p>/g)) {
    out += m[1] === undefined ? "\n" : decodeXml(m[1]);
    if (out.length > most * 2) break; // enough; tidy() caps it
  }
  return tidy(out, most);
}

async function pdfText(b: Uint8Array, most: number): Promise<string> {
  // unpdf is ESM-only; a dynamic import works under tsx (CJS-compiled tests) and in the Next server bundle.
  const { getDocumentProxy, extractText: unpdfText } = await import("unpdf");
  let doc: Awaited<ReturnType<typeof getDocumentProxy>> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ResumeTextError("This PDF took too long to read.")), PDF_TIMEOUT_MS); });
  try {
    const work = (async () => {
      // pdf.js may detach the buffer it is given, so pass a copy. (This build has no eval/new Function path to disable.)
      doc = await getDocumentProxy(new Uint8Array(b));
      return (await unpdfText(doc, { mergePages: true })).text;
    })();
    work.catch(() => {}); // a late rejection after a timeout must not become unhandled
    return tidy(await Promise.race([work, timeout]), most);
  } catch (e) {
    if (e instanceof ResumeTextError) throw e;
    throw new ResumeTextError("This PDF could not be read. It may be password-protected or damaged.");
  } finally {
    clearTimeout(timer);
    await doc?.loadingTask.destroy().catch(() => {}); // frees pdf.js state; this pdf.js has no PDFDocumentProxy.destroy
  }
}

/** Plain text of a sniffed file, whitespace collapsed, at most `most` chars. Throws ResumeTextError. */
export async function extractText(b: Uint8Array, kind: ResumeKind, most = MAX_RESUME_TEXT): Promise<string> {
  return kind === "pdf" ? pdfText(b, most) : docxText(b, most);
}

/** Basename with only ASCII letters, digits, ". _ - space"; safe inside a quoted Content-Disposition filename. */
export function safeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const s = base.replace(/[^A-Za-z0-9._\- ]/g, "").replace(/^[.\s]+/, "").trim().slice(0, 120).trim();
  return s || "resume";
}

/** Ensures a (safe) name ends in the extension for `kind`, keeping the result within 120 chars. */
export function withExtension(name: string, kind: ResumeKind): string {
  const ext = `.${kind}`;
  return name.toLowerCase().endsWith(ext) ? name : name.slice(0, 120 - ext.length) + ext;
}
