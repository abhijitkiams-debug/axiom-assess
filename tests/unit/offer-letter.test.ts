// offer-and-join tasks 3 and 3a: templates, the PDF made from one, what an uploaded PDF may hold, and the signature page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { extractText, getDocumentProxy } from "unpdf";
import { PDFDocument } from "@cantoo/pdf-lib";
import { blanks, fill, RECORD_BLANKS, STARTER } from "../../src/lib/offers/letter";
import { checkPdf, makeLetter, signPdf } from "../../src/lib/offers/pdf";
import { inPdfWorker } from "../../src/lib/offers/pdf-run";

const text = async (b: Uint8Array) => (await extractText(await getDocumentProxy(b.slice()), { mergePages: true })).text.replace(/\s+/g, " ");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const pdf = async (change: (d: PDFDocument) => void = () => {}) => { const d = await PDFDocument.create(); d.addPage(); change(d); return new Uint8Array(await d.save()); };

test("blanks: terms fill themselves in, the rest are asked for, once each", () => {
  const t = "Dear {{name}},\n\nYou join as {{Job Title}} on {{ joining date }}. Pay: {{salary}} a year, {{salary}}. Bonus {{joining bonus}}.";
  assert.deepEqual(blanks(t), ["salary", "joining bonus"]);
  const r = fill(t, { name: "Priya Nair", "job title": "Analyst", "joining date": "12 Jan 2027" }, { salary: "12,00,000", "joining bonus": "" });
  assert.deepEqual(r.empty, ["joining bonus"]);
  const ok = fill(t, { name: "Priya Nair", "job title": "Analyst", "joining date": "12 Jan 2027" }, { salary: "12,00,000", "joining bonus": "none" });
  assert.deepEqual(ok, { empty: [], text: "Dear Priya Nair,\n\nYou join as Analyst on 12 Jan 2027. Pay: 12,00,000 a year, 12,00,000. Bonus none." });
  assert.equal(fill("{{name}} {{salary}}", { name: "{{salary}}" }, { salary: "5" }).text, "{{salary}} 5", "a value is never read as a blank");
  assert.deepEqual(fill("{{grade}}", { grade: "" }, {}).empty, ["grade"], "a term the offer leaves out is named too");
  assert.deepEqual(blanks(STARTER), ["salary"]);
});

test("a letter holds the whole text, over as many pages as it needs", async () => {
  const long = Array.from({ length: 120 }, (_, i) => `Paragraph ${i} of the letter, long enough that it has to wrap onto another line when it is printed on a page of A4 paper.`).join("\n\n");
  const b = await makeLetter("Acme India", `# Offer\n\nDear José,\n\nPay: ₹12,00,000 – yearly\n\n${long}`);
  const t = await text(b);
  assert.match(t, /Acme India.*Offer.*Dear José, Pay: Rs\. ?12,00,000 – yearly/);
  for (const i of [0, 60, 119]) assert.ok(t.includes(`Paragraph ${i} of`), `paragraph ${i}`);
  assert.ok((await PDFDocument.load(b)).getPageCount() > 3);
  await assert.rejects(makeLetter("Acme", "Dear नेहा"), /can.t print .*न/);
  assert.ok((await text(await makeLetter("Acme", "x".repeat(400)))).length > 380, "a word wider than the page is broken, not lost");
});

test("an uploaded PDF is refused when it is damaged, locked, or does more than show pages", async () => {
  await checkPdf(await pdf());
  await assert.rejects(checkPdf(new TextEncoder().encode("%PDF-1.4 nonsense")), /damaged/i);
  await assert.rejects(checkPdf(await pdf((d) => d.addJavaScript("a", "app.alert(1)"))), /script/i);
  await assert.rejects(checkPdf(await pdf((d) => d.catalog.set(d.context.obj("OpenAction") as never, d.context.obj({ S: "Launch", F: "x.exe" })))), /script|program/i);
  await assert.rejects(checkPdf(await pdf((d) => { d.attach(new Uint8Array([1, 2]), "x.exe"); })), /script|file/i);
  await assert.rejects(checkPdf(await pdf((d) => { d.encrypt({ userPassword: "a", ownerPassword: "b" }); })), /password|locked/i);
});

/** A PNG of one colour, with these parts added after its header. */
function png(w: number, h: number, extra: (part: (type: string, d: Buffer) => Buffer, head: Buffer) => Buffer[] = () => []) {
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const part = (type: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(type), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), ...extra(part, head), part("IDAT", deflateSync(Buffer.alloc((w * 4 + 1) * h))), part("IEND", Buffer.alloc(0))]));
}

test("the signed copy is the letter plus one page: name, time, version and fingerprint; drawn or typed", async () => {
  const letter = await makeLetter("Acme India", "Dear Priya, welcome.");
  const x = { name: "Priya Nair", at: "26 Dec 2026, 14:05 IST", letter: "Version 2", sha256: sha(letter), company: "Acme" };
  for (const drawn of [undefined, png(600, 200)]) {
    const signed = await signPdf(letter, { ...x, drawn });
    const [a, b] = [await PDFDocument.load(letter), await PDFDocument.load(signed)];
    assert.equal(b.getPageCount(), a.getPageCount() + 1);
    const t = await text(signed);
    assert.ok(t.includes("Dear Priya, welcome."));
    for (const s of ["Priya Nair", x.at, "Version 2", x.sha256.slice(0, 32), "Signed in Axiom"]) assert.ok(t.replace(/ /g, "").includes(s.replace(/ /g, "")), s);
  }
  await signPdf(letter, { ...x, name: "नेहा शर्मा", drawn: png(600, 200) }); // a name the font lacks must not stop anyone from signing
  await assert.rejects(signPdf(letter, { ...x, drawn: png(9000, 9000) }), /signature/i);
  await assert.rejects(signPdf(letter, { ...x, drawn: new Uint8Array([1, 2, 3]) }), /signature/i);
});

test("both run in a worker, whose refusal reaches the person and whose crash does not", async () => {
  const letter = await makeLetter("Acme India", "Hello");
  await inPdfWorker({ do: "check", bytes: letter });
  const signed = await inPdfWorker({ do: "sign", bytes: letter, sign: { name: "A B", at: "now", letter: "Version 1", sha256: "x", company: "Acme" } });
  assert.ok(signed && signed.length > letter.length);
  await assert.rejects(inPdfWorker({ do: "check", bytes: await pdf((d) => d.addJavaScript("a", "1")) }), /script/i);
  await assert.rejects(inPdfWorker({ do: "check", bytes: letter }, 1), /too long/i);
});

test("a drawn signature that would unpack into far more than it is, is refused or stripped", async () => {
  const letter = await makeLetter("Acme India", "Hello");
  const x = { name: "A B", at: "now", letter: "Version 1", sha256: "x", company: "Acme" };
  const twice = png(600, 200, (part, head) => { const big = Buffer.from(head); big.writeUInt32BE(30_000, 0); big.writeUInt32BE(30_000, 4); return [part("IHDR", big)]; });
  await assert.rejects(signPdf(letter, { ...x, drawn: twice }), /signature/i);
  const bomb = deflateSync(Buffer.alloc(150_000_000));
  const before = process.memoryUsage().arrayBuffers;
  const text = png(600, 200, (part) => [part("zTXt", Buffer.concat([Buffer.from("a\0\0"), bomb])), part("iCCP", Buffer.concat([Buffer.from("a\0\0"), bomb]))]);
  const signed = await signPdf(letter, { ...x, drawn: text }); // some browsers add a colour profile of their own
  assert.ok(signed.length < 100_000, "what was added is left out");
  assert.ok(process.memoryUsage().arrayBuffers - before < 100_000_000);
});

test("the signed copy begins with the letter, byte for byte (AC-A11)", async () => {
  const d = await PDFDocument.create(); d.addPage().drawText("Plain");
  const old = new Uint8Array(await d.save({ useObjectStreams: false }));
  for (const letter of [await makeLetter("Acme India", "Hello"), old]) {
    const signed = await signPdf(letter, { name: "A B", at: "now", letter: "Version 1", sha256: "x", company: "Acme", drawn: png(600, 200) });
    assert.ok(Buffer.from(signed.subarray(0, letter.length)).equals(Buffer.from(letter)));
    assert.match(await text(signed), /Signature/);
  }
});

test("a small PDF that unpacks into a huge one is stopped, and the next one is still read", async () => {
  const z = deflateSync(Buffer.alloc(700_000_000), { level: 1 });
  const head = Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${z.length} >>\nstream\n`);
  const bomb = new Uint8Array(Buffer.concat([head, z, Buffer.from("\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF")]));
  let peak = 0; const start = process.memoryUsage.rss();
  const watch = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss() - start); }, 5);
  const [bad, good] = await Promise.allSettled([inPdfWorker({ do: "check", bytes: bomb }), inPdfWorker({ do: "check", bytes: await makeLetter("Acme", "Hello") })]);
  clearInterval(watch);
  assert.match(String((bad as PromiseRejectedResult).reason), /could not be read/);
  assert.equal(good.status, "fulfilled");
  assert.ok(peak < 350_000_000, `grew by ${peak}`);
});

test("long text without a space takes no time to lay out", async () => {
  const from = Date.now();
  await makeLetter("Acme", "x".repeat(60_000));
  assert.ok(Date.now() - from < 3000, `${Date.now() - from} ms`);
});

test("letters for employees know two more blanks; in an offer those are still asked for", () => {
  const t = "{{name}} {{employee number}} {{last day}} {{last day to answer}}";
  assert.deepEqual(blanks(t), ["employee number", "last day"]);
  assert.deepEqual(blanks(t, RECORD_BLANKS), ["last day to answer"]);
  assert.deepEqual(fill(t, { name: "A", "last day": "x" }, { "employee number": "1", "last day": "2", "last day to answer": "3" }).text, "A 1 2 ");
  assert.deepEqual(fill(t, { name: "A", "employee number": "E1", "last day": "D" }, { "last day to answer": "3" }, RECORD_BLANKS).text, "A E1 D 3");
});
