// offer-and-join task 3: files are sealed as bytes, bound to their own row, and told apart by content.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openBytes, sealBytes } from "../../src/lib/secrets";
import { readForm, readUpload, sniff, type FileType } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const upload = (body: Uint8Array, name: string) => { const f = new FormData(); f.set("file", new File([body.slice()], name)); const r = new Request("http://x", { method: "POST", body: f }); return r; };
const sized = async (r: Request, n?: number) => { const b = await r.arrayBuffer(); return new Request("http://x", { method: "POST", body: b, headers: { "content-type": r.headers.get("content-type")!, "content-length": String(n ?? b.byteLength) } }); };

test("sealed bytes come back exactly, cost 29 bytes, and open only for their own row", () => {
  const b = Buffer.from("Annual salary 12,00,000");
  const s = sealBytes(b, "offer-file:a");
  assert.equal(s.length, b.length + 29);
  assert.ok(!s.includes("salary"));
  assert.deepEqual(openBytes(s, "offer-file:a"), b);
  assert.throws(() => openBytes(s, "offer-file:b"));
  const bad = Buffer.from(s); bad[bad.length - 1] ^= 1;
  assert.throws(() => openBytes(bad, "offer-file:a"));
  assert.throws(() => openBytes(Buffer.alloc(5), "offer-file:a"));
});

test("the type is read from the bytes, not the name", () => {
  assert.equal(sniff(new TextEncoder().encode("%PDF-1.7")), "pdf");
  assert.equal(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpg");
  assert.equal(sniff(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])), "png");
  assert.equal(sniff(new TextEncoder().encode("MZ")), null);
});

const readFile = async (r: Request, allow: FileType[]) => { const f = await readForm(r); return f instanceof FormData ? readUpload(f.get("file"), allow) : f; };

test("an upload is checked before it is believed", async () => {
  const letter = await makeLetter("Acme", "Hi");
  const ok = await readFile(await sized(upload(letter, "../My letter.exe")), ["pdf"]);
  assert.ok(!("error" in ok));
  assert.deepEqual([ok.name, ok.type, ok.size, ok.sha256.length], ["My letter.exe.pdf", "pdf", letter.length, 64]);
  const err = async (r: Request, allow: ("pdf" | "jpg" | "png")[] = ["pdf"]) => { const x = await readFile(r, allow); assert.ok("error" in x); return [x.status, x.error] as const; };
  assert.match((await err(await sized(upload(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "a.pdf"))))[1], /PDF/);
  assert.match((await err(await sized(upload(new TextEncoder().encode("%PDF-1.4 broken"), "a.pdf"))))[1], /damaged/i);
  assert.match((await err(await sized(upload(letter, "a.pdf"), 6 * 1024 * 1024)))[1], /5 MB/);
  assert.equal((await err(upload(letter, "a.pdf")))[0], 411, "no length, so nothing is read");
});
