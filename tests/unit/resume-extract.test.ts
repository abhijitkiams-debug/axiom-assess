import test from "node:test";
import assert from "node:assert/strict";
import { extractTextIsolated } from "../../src/lib/resume-extract";
import { ResumeTextError } from "../../src/lib/resume";

/** Same minimal one-page PDF as resume.test.ts. */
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
  return new TextEncoder().encode(out);
}

test("extracts the PDF text through the worker", async () => {
  assert.match(await extractTextIsolated(pdf("Ada Lovelace Analyst"), "pdf"), /Ada Lovelace Analyst/);
});

test("a damaged PDF gives ResumeTextError with the worker's safe message", async () => {
  await assert.rejects(extractTextIsolated(new TextEncoder().encode("%PDF-1.4\n\x00\x01garbage garbage garbage"), "pdf"), (e) => e instanceof ResumeTextError && /could not be read/.test(e.message));
});

test("a timed-out (terminated) worker gives ResumeTextError", async () => {
  await assert.rejects(extractTextIsolated(pdf("slow"), "pdf", 1), (e) => e instanceof ResumeTextError && /too long/.test(e.message));
});
