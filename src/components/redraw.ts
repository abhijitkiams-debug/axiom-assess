const MOST_BYTES = 300 * 1024; // the server checks again

/** The picture drawn anew, at most `side` pixels each way; `square` keeps its middle only. Drawing it again leaves out where it was taken. */
export async function drawn(file: File, side: number, square = false): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!, short = Math.min(img.width, img.height);
  const [w, h] = square ? [short, short] : [img.width, img.height], scale = square ? side / short : Math.min(1, side / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  g.fillStyle = "#fff"; // behind a see-through picture
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas;
}
/** As a JPEG of at most so many bytes. */
export async function asJpeg(canvas: HTMLCanvasElement, most = MOST_BYTES): Promise<Blob> {
  for (const quality of [0.85, 0.6, 0.3]) {
    const made = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", quality));
    if (made && made.size <= most) return made;
  }
  throw new Error("too large");
}
export const redraw = async (file: File, side: number, square = false): Promise<Blob> => asJpeg(await drawn(file, side, square));
