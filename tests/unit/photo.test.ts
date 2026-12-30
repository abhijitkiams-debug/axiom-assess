// hr-home task 13: only what makes the picture is kept (D9, DESIGN section 4): no place, no words, nothing after the end; anything else is refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanJpeg, MOST_BYTES } from "../../src/lib/people/photo-clean";
import { JPEG, PROGRESSIVE, withPart } from "../fixtures/photo";

const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(s);
const markers = (b: Uint8Array) => { const out: number[] = []; for (let i = 2; i < b.length && b[i + 1] !== 0xda; i += 2 + b[i + 2] * 256 + b[i + 3]) out.push(b[i + 1]); return out; };

test("a photo with a location, a comment and words after its end comes out as the picture alone", () => {
  const plain = cleanJpeg(JPEG)!;
  assert.ok(plain && !markers(plain).some((m) => m >= 0xe0), "not even who made it");
  const full = Buffer.concat([withPart(withPart(JPEG, 0xe1, "Exif\0\0GPS 18.52,73.85"), 0xfe, "secret comment"), Buffer.from("<script>after the end</script>")]);
  assert.ok(has(full, "GPS"));
  assert.deepEqual(cleanJpeg(full), plain);
  assert.deepEqual(cleanJpeg(plain), plain, "cleaning twice changes nothing");
});

test("a location between the scans of a progressive picture goes too", () => {
  const plain = cleanJpeg(PROGRESSIVE)!, at = Buffer.from(PROGRESSIVE).lastIndexOf(Buffer.from([0xff, 0xda]));
  assert.ok(plain.length > 200);
  const hidden = withPart(new Uint8Array([0, 0, ...PROGRESSIVE.slice(at)]), 0xe1, "GPS here").slice(2);
  assert.deepEqual(cleanJpeg(new Uint8Array([...PROGRESSIVE.slice(0, at), ...hidden])), plain);
});

test("refused: not a JPEG, cut short anywhere, too large, too many pixels, no picture in it", () => {
  assert.equal(cleanJpeg(Buffer.from("%PDF-1.7 pretending to be a photo")), null);
  assert.equal(cleanJpeg(new Uint8Array()), null);
  for (let n = 0; n < JPEG.length; n++) assert.equal(cleanJpeg(JPEG.slice(0, n)), null, `cut at ${n}`);
  assert.equal(cleanJpeg(new Uint8Array(Buffer.concat([JPEG, Buffer.alloc(MOST_BYTES)]))), null);
  assert.equal(cleanJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), null);
  const huge = new Uint8Array(JPEG), sof = Buffer.from(huge).indexOf(Buffer.from([0xff, 0xc0]));
  huge.set([0xff, 0xff, 0xff, 0xff], sof + 5);
  assert.equal(cleanJpeg(huge), null, "a small file can open into a picture that fills the memory of whoever looks");
});

test("refused: more scans than any camera makes, which would keep every screen that shows it busy", () => {
  const b = Buffer.from(PROGRESSIVE), at = b.lastIndexOf(Buffer.from([0xff, 0xda])), scan = b.subarray(at, b.length - 2);
  const times = (n: number) => new Uint8Array(Buffer.concat([b.subarray(0, at), ...Array(n).fill(scan), b.subarray(b.length - 2)]));
  assert.ok(cleanJpeg(times(5)));
  assert.equal(cleanJpeg(times(200)), null);
});

test("whatever byte is wrong, it answers and never keeps a part it doesn't know", () => {
  for (let i = 0; i < JPEG.length; i++) for (const x of [0, 0xff, 0xe1, 0xd9]) {
    const b = new Uint8Array(JPEG); b[i] = x;
    const c = cleanJpeg(b);
    if (c) assert.ok(c.length <= b.length && !markers(c).some((m) => m >= 0xe0), `byte ${i}`);
  }
});
