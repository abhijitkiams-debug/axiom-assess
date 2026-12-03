import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { sniffResume, extractText, safeFileName, withExtension, ResumeTextError, MAX_DOCX_XML_BYTES, MAX_RESUME_TEXT } from "../../src/lib/resume";

const enc = (s: string) => new TextEncoder().encode(s);

const CT = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>`;
const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const docXml = (body: string) => `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`;

async function docx(files: Record<string, string>) {
  const z = new JSZip();
  for (const [k, v] of Object.entries(files)) z.file(k, v);
  return z.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Minimal one-page PDF with a correct xref table; byte offsets are computed, the content is literal. */
function pdf(phrase: string) {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 12 Tf 72 720 Td (${phrase}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return enc(out);
}

test("sniffs a PDF and a DOCX", async () => {
  assert.equal(await sniffResume(pdf("Hello")), "pdf");
  assert.equal(await sniffResume(await docx({ "[Content_Types].xml": CT, "word/document.xml": docXml(para("x")) })), "docx");
});

test("a text file renamed .pdf is not a resume", async () => {
  assert.equal(await sniffResume(enc("just some text, not a pdf")), null);
});

test("a zip without word/document.xml is not a resume", async () => {
  assert.equal(await sniffResume(await docx({ "[Content_Types].xml": CT, "other.xml": "<a/>" })), null);
});

test("empty bytes and a corrupt zip are not a resume", async () => {
  assert.equal(await sniffResume(new Uint8Array()), null);
  assert.equal(await sniffResume(enc("PK\x03\x04garbage")), null);
});

test("a zip with too many entries is refused", async () => {
  const files: Record<string, string> = { "[Content_Types].xml": CT, "word/document.xml": docXml(para("x")) };
  for (let i = 0; i < 1001; i++) files[`f/${i}.txt`] = "";
  const b = await docx(files);
  assert.equal(await sniffResume(b), null);
  await assert.rejects(extractText(b, "docx"), ResumeTextError);
});

test("extractText returns DOCX paragraphs on separate lines, entities decoded, whitespace collapsed", async () => {
  const b = await docx({ "[Content_Types].xml": CT, "word/document.xml": docXml(para("Jane   Doe") + para("Skills: C &amp; Go") + para("  ")) });
  assert.equal(await extractText(b, "docx"), "Jane Doe\nSkills: C & Go");
});

test("a DOCX whose document.xml exceeds the limit throws", async () => {
  const big = docXml(para("a".repeat(MAX_DOCX_XML_BYTES + 1)));
  await assert.rejects(extractText(await docx({ "[Content_Types].xml": CT, "word/document.xml": big }), "docx"), ResumeTextError);
});

test("a DOCX that lies about document.xml's size is still stopped while inflating", async () => {
  const b = await docx({ "[Content_Types].xml": CT, "word/document.xml": docXml(para("a".repeat(MAX_DOCX_XML_BYTES + 1))) });
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i + 46 < b.length; i++) {
    // central directory header for document.xml: declare an uncompressed size of 100 bytes
    if (v.getUint32(i, true) === 0x02014b50 && new TextDecoder().decode(b.subarray(i + 46, i + 46 + v.getUint16(i + 28, true))) === "word/document.xml") v.setUint32(i + 24, 100, true);
  }
  await assert.rejects(extractText(b, "docx"), (e) => e instanceof ResumeTextError && /too large/.test(e.message));
});

test("regression: unclosed <w:t tags do not cause quadratic regex backtracking", async () => {
  const b = await docx({ "[Content_Types].xml": CT, "word/document.xml": "<w:t ".repeat(200_000) });
  const t0 = performance.now();
  await extractText(b, "docx");
  assert.ok(performance.now() - t0 < 1000, `took ${Math.round(performance.now() - t0)} ms`);
});

test("withExtension keeps or adds the extension for the kind", () => {
  assert.equal(withExtension(safeFileName("बायोडाटा.pdf"), "pdf").endsWith(".pdf"), true);
  assert.equal(withExtension("cv.pdf", "pdf"), "cv.pdf");
  assert.equal(withExtension("CV.DOCX", "docx"), "CV.DOCX");
  assert.equal(withExtension("cv.pdf", "docx"), "cv.pdf.docx");
  const long = withExtension(safeFileName("x".repeat(300) + ".pdf"), "pdf");
  assert.equal(long.endsWith(".pdf"), true);
  assert.ok(long.length <= 120);
});

test("DOCX text is capped at MAX_RESUME_TEXT", async () => {
  const b = await docx({ "[Content_Types].xml": CT, "word/document.xml": docXml(para("b".repeat(MAX_RESUME_TEXT + 500))) });
  assert.equal((await extractText(b, "docx")).length, MAX_RESUME_TEXT);
});

test("the PDF text contains the literal from the fixture", async () => {
  assert.match(await extractText(pdf("Ada Lovelace Analyst"), "pdf"), /Ada Lovelace Analyst/);
});

test("a corrupt PDF throws ResumeTextError", async () => {
  await assert.rejects(extractText(enc("%PDF-1.4\n\x00\x01garbage garbage garbage"), "pdf"), ResumeTextError);
});

test("safeFileName strips path and header-breaking characters", () => {
  assert.equal(safeFileName('../a"b\r\nc.pdf'), "abc.pdf");
  assert.equal(safeFileName("C:\\Users\\x\\My CV;1.docx"), "My CV1.docx");
  assert.equal(safeFileName("../.."), "resume");
  assert.equal(safeFileName("é\u0000"), "resume");
  assert.equal(safeFileName("x".repeat(300) + ".pdf").length, 120);
});
