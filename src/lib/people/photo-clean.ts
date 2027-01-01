/** A photo as it is kept: only the parts of a JPEG that make the picture (hr-home DESIGN section 4). Where it was taken, by what, and any words in it stay out. */
/** `side`: a small file can open into a picture that fills the memory of whoever looks at it. */
type Most = { bytes: number; side: number };
export const MOST_BYTES = 300 * 1024;
const PHOTO: Most = { bytes: MOST_BYTES, side: 1024 };
/** A paper has to stay readable (field-hiring DESIGN-PART-B section 6). */
export const PAPER_PICTURE: Most = { bytes: 2 * 1024 * 1024, side: 1600 };
const MOST_SCANS = 20; // each one is a pass over the whole picture; programs make about ten

/** The same picture with nothing else in it, or null when it isn't one we can read whole. */
export function cleanJpeg(b: Uint8Array, most: Most = PHOTO): Uint8Array | null {
  if (b.length > most.bytes || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep = [b.subarray(0, 2)];
  let framed = false, scans = 0;
  for (let i = 2; i + 1 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; } // padding
    if (marker === 0xd9) return framed && scans ? new Uint8Array(Buffer.concat([...keep, b.subarray(i, i + 2)])) : null;
    if (i + 3 >= b.length) return null;
    const size = b[i + 2] * 256 + b[i + 3], next = i + 2 + size;
    if (size < 2 || next > b.length) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xc2, isScan = marker === 0xda;
    if (isFrame) {
      const height = b[i + 5] * 256 + b[i + 6], width = b[i + 7] * 256 + b[i + 8], colours = b[i + 9];
      if (framed || size !== 8 + 3 * colours || (colours !== 1 && colours !== 3) || !height || !width || height > most.side || width > most.side) return null;
      framed = true;
    } else if (isScan) {
      if (!framed || size !== 6 + 2 * b[i + 4] || ++scans > MOST_SCANS) return null;
    } else if (marker === 0xfe || (marker >= 0xe0 && marker <= 0xef)) { i = next; continue; } // words, and what cameras and programs add
    else if (marker !== 0xdb && marker !== 0xc4 && marker !== 0xdd) return null;
    let end = next;
    // After a scan's header comes the picture itself, up to the next marker that is neither a restart nor an escaped 0xff.
    if (isScan) while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++;
    keep.push(b.subarray(i, end));
    i = end;
  }
  return null; // it stops before its end
}
