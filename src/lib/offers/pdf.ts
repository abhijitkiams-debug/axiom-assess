/**
 * Writing, checking and signing PDFs (offer-and-join, DESIGN section 5). Files people upload go through pdf-run.ts, off the main thread.
 * Only this file and what it imports may load in the worker: Node runs it directly, so no "@/" paths.
 */
import { PDFDict, PDFDocument, PDFName, StandardFonts, rgb, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";

/** The message is for the person. */
export class PdfError extends Error { name = "PdfError"; }

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 64;
const INK = rgb(0.1, 0.1, 0.12);
const GREY = rgb(0.4, 0.4, 0.44);

/** Breaks one paragraph into lines that fit; a word wider than the page is cut. */
function lines(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/)) {
    if (line && font.widthOfTextAtSize(`${line} ${word}`, size) <= width) { line += ` ${word}`; continue; }
    if (line) out.push(line);
    if (font.widthOfTextAtSize(word, size) > width) {
      let [piece, wide] = ["", 0]; // adding up letters: measuring ever shorter pieces of a long word takes minutes
      for (const c of word) {
        const w = font.widthOfTextAtSize(c, size);
        if (wide + w > width) { out.push(piece); [piece, wide] = ["", 0]; }
        piece += c;
        wide += w;
      }
      word = piece;
    }
    line = word;
  }
  return [...out, line];
}

/** The built-in fonts have no rupee sign and cover Western European letters only. Anything else is named, so HR knows what to change. */
function printable(text: string, font: PDFFont): string {
  const s = text.normalize("NFC").replace(/₹\s*/g, "Rs. ").replace(/[\t\u00a0]/g, " ");
  const known = new Set(font.getCharacterSet());
  const odd = [...new Set([...s].filter((c) => c !== "\n" && !known.has(c.codePointAt(0)!)))];
  if (odd.length) throw new PdfError(`Axiom can't print ${odd.slice(0, 5).join(" ")} in a letter. Change it, or upload the letter as a PDF.`);
  return s;
}

/** For each text: why it can't be printed, or null. */
export async function unprintable(texts: string[]): Promise<(string | null)[]> {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  return texts.map((t) => { try { printable(t.replace(/\r\n?/g, "\n"), font); return null; } catch (e) { if (e instanceof PdfError) return e.message; throw e; } });
}

/** A letter from finished text: a blank line starts a paragraph, "# " a heading. `number` goes at the foot of every page. */
export async function makeLetter(company: string, text: string, number?: string): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  const [body, bold] = [await d.embedFont(StandardFonts.Helvetica), await d.embedFont(StandardFonts.HelveticaBold)];
  const width = A4[0] - 2 * MARGIN;
  let page: PDFPage = d.addPage(A4);
  let y = A4[1] - MARGIN;
  const write = (s: string, font: PDFFont, size: number, after: number) => {
    for (const l of lines(s, font, size, width)) {
      if (y < MARGIN + size) { page = d.addPage(A4); y = A4[1] - MARGIN; }
      page.drawText(l, { x: MARGIN, y: y - size, size, font, color: INK });
      y -= size * 1.5;
    }
    y -= after;
  };
  write(printable(company, bold), bold, 13, 18);
  for (const p of printable(text.replace(/\r\n?/g, "\n"), body).split(/\n\s*\n/).filter((x) => x.trim())) {
    if (p.startsWith("# ")) write(p.slice(2).trim(), bold, 15, 8);
    else { for (const l of p.split("\n")) write(l.trim(), body, 11, 0); y -= 8; }
  }
  if (number) for (const p of d.getPages()) p.drawText(`No. ${number}`, { x: MARGIN, y: MARGIN / 2, size: 9, font: body, color: GREY });
  return d.save();
}

async function load(bytes: Uint8Array, forIncrementalUpdate = false): Promise<PDFDocument> {
  try {
    const d = await PDFDocument.load(bytes, { updateMetadata: false, forIncrementalUpdate });
    if (d.getPageCount() > 0) return d;
  } catch (e) {
    // By its message: the library's own error class does not survive instanceof.
    if (e instanceof Error && /is encrypted/.test(e.message)) throw new PdfError("This PDF is locked with a password. Remove it, then upload the file again.");
  }
  throw new PdfError("This PDF is damaged. Save it again, then upload it.");
}

/** Names that make a PDF do more than show pages: run a script, start a program, send a form, or carry another file. */
const ACTIVE = new Set(["JavaScript", "JS", "Launch", "EmbeddedFile", "EmbeddedFiles", "RichMedia", "SubmitForm", "ImportData", "GoToE", "GoToR", "XFA"].map((n) => `/${n}`));

export async function checkPdf(bytes: Uint8Array): Promise<void> {
  const d = await load(bytes);
  const todo: unknown[] = d.context.enumerateIndirectObjects().map(([, o]) => o);
  while (todo.length) {
    const o = todo.pop() as { dict?: unknown; array?: unknown[] } | undefined;
    const names: PDFName[] = [];
    if (o instanceof PDFName) names.push(o);
    const dict = o instanceof PDFDict ? o : o?.dict instanceof PDFDict ? o.dict : null;
    if (dict) for (const [k, v] of dict.entries()) { names.push(k); todo.push(v); }
    else if (Array.isArray(o?.array)) todo.push(...o.array);
    if (names.some((n) => ACTIVE.has(`/${n.decodeText()}`))) throw new PdfError("This PDF holds a script, a program or another file. Print it to a new PDF, then upload that.");
  }
}

export type Sign = { name: string; at: string; letter: string; sha256: string; company: string; drawn?: Uint8Array };
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];

/** Only the size and the picture of a PNG, or null. A second size, or text and colour profiles, can make a small file unpack into gigabytes. */
function plainPng(b: Uint8Array): Uint8Array | null {
  if (PNG.some((x, i) => b[i] !== x)) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length; ) {
    const end = at + 12 + v.getUint32(at);
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    if (end > b.length || (type === "IHDR") !== (at === 8)) return null;
    if (at === 8 && (end !== 33 || v.getUint32(16) > 2000 || v.getUint32(20) > 1000)) return null;
    if (["IHDR", "IDAT", "IEND"].includes(type)) parts.push(b.subarray(at, end));
    if (type === "IEND") return new Uint8Array(Buffer.concat(parts));
    at = end;
  }
  return null;
}

/** The letter byte for byte, then one more page that says who signed it, when, and exactly which file. */
export async function signPdf(letter: Uint8Array, x: Sign): Promise<Uint8Array> {
  const d = await load(letter, true);
  const page = d.addPage(A4);
  const [body, bold, script] = [await d.embedFont(StandardFonts.Helvetica), await d.embedFont(StandardFonts.HelveticaBold), await d.embedFont(StandardFonts.TimesRomanItalic)];
  // A name the font lacks shows as "?" here; the drawn signature and the record in Axiom still hold it. Nobody is stopped from signing by their name.
  const known = new Set(body.getCharacterSet());
  const safe = (s: string) => [...s.normalize("NFC")].map((c) => (known.has(c.codePointAt(0)!) ? c : "?")).join("");
  const put = (s: string, y: number, size: number, font = body, color = INK) => page.drawText(safe(s), { x: MARGIN, y, size, font, color });
  put("Signature", 740, 18, bold);
  put(`This page belongs to the letter from ${x.company} before it.`, 716, 10, body, GREY);
  if (x.drawn) {
    const png = plainPng(x.drawn);
    const image = png && (await d.embedPng(png).catch(() => null));
    if (!image) throw new PdfError("Your signature could not be read. Draw it again.");
    page.drawImage(image, { x: MARGIN, y: 590, ...image.scaleToFit(300, 100) });
  } else put(x.name, 620, Math.min(34, (34 * (A4[0] - 2 * MARGIN)) / script.widthOfTextAtSize(safe(x.name), 34)), script);
  page.drawLine({ start: { x: MARGIN, y: 578 }, end: { x: MARGIN + 300, y: 578 }, thickness: 0.75, color: GREY });
  const rows = [["Name", x.name], ["Signed", x.at], ["Letter", x.letter], ["Fingerprint", x.sha256.slice(0, 32)], ["", x.sha256.slice(32)]];
  rows.forEach(([k, v], i) => { put(k, 548 - i * 20, 10, body, GREY); page.drawText(safe(v), { x: MARGIN + 90, y: 548 - i * 20, size: 10, font: body, color: INK }); });
  put("Signed in Axiom, after signing in and entering a password. The fingerprint (SHA-256) is of the letter without this page.", 430, 8, body, GREY);
  return d.commit();
}
