"use client";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { asJpeg } from "./redraw";

/** Where a cover lies, as parts of the picture's width and height. */
export type Cover = { what: string; x: number; y: number; w: number; h: number };
/** About where they are on a card held upright. The person puts them right. */
export const TO_COVER: Cover[] = [{ what: "First 8 digits", x: 0.25, y: 0.72, w: 0.32, h: 0.12 }, { what: "QR code", x: 0.68, y: 0.28, w: 0.27, h: 0.4 }];
const LEAST = 0.05, STEP = 0.01;
const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const moved = (c: Cover, dx: number, dy: number): Cover => ({ ...c, x: between(c.x + dx, 0, 1 - c.w), y: between(c.y + dy, 0, 1 - c.h) });
const sized = (c: Cover, dx: number, dy: number): Cover => ({ ...c, w: between(c.w + dx, LEAST, 1 - c.x), h: between(c.h + dy, LEAST, 1 - c.y) });

/** What is sent: a new picture with the covers drawn into it, never smaller than they were shown. */
export async function covered(picture: HTMLCanvasElement, covers: Cover[], most: number): Promise<Blob> {
  const made = document.createElement("canvas"), g = made.getContext("2d")!, { width, height } = picture;
  made.width = width; made.height = height;
  g.drawImage(picture, 0, 0);
  g.fillStyle = "#000";
  for (const c of covers) { const x = Math.floor(c.x * width), y = Math.floor(c.y * height); g.fillRect(x, y, Math.ceil((c.x + c.w) * width) - x, Math.ceil((c.y + c.h) * height) - y); }
  return asJpeg(made, most);
}

/** The picture on this phone, with covers to move and size by finger, mouse or arrow keys (field-hiring D8). Nothing has been sent yet. */
export default function CoverPicture({ picture, covers, onChange }: { picture: HTMLCanvasElement; covers: Cover[]; onChange: (covers: Cover[]) => void }) {
  const shown = useRef<HTMLCanvasElement>(null), held = useRef<{ x: number; y: number; was: Cover; how: typeof moved } | null>(null);
  useEffect(() => {
    const c = shown.current!;
    c.width = picture.width; c.height = picture.height;
    c.getContext("2d")!.drawImage(picture, 0, 0);
  }, [picture]);
  const put = (i: number, c: Cover) => onChange(covers.map((old, j) => (j === i ? c : old)));
  const down = (e: PointerEvent, was: Cover) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = { x: e.clientX, y: e.clientY, was, how: (e.target as HTMLElement).dataset.size ? sized : moved };
  };
  const move = (e: PointerEvent, i: number) => {
    const from = held.current, box = shown.current!.getBoundingClientRect();
    if (from) put(i, from.how(from.was, (e.clientX - from.x) / box.width, (e.clientY - from.y) / box.height));
  };
  const key = (e: KeyboardEvent, i: number) => {
    const by = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[e.key];
    if (!by) return;
    e.preventDefault();
    put(i, (e.shiftKey ? sized : moved)(covers[i], ...by));
  };
  return (
    <div className="space-y-3">
      <p id="covers-how" className="text-sm text-ink-700">Drag each black cover to where it belongs, and pull its corner to make it larger. With a keyboard: arrow keys move it, Shift and the arrow keys change its size.</p>
      <div className="relative w-full max-w-xl select-none">
        <canvas ref={shown} role="img" aria-label="The picture you chose" className="block h-auto w-full rounded-lg" />
        {covers.map((c, i) => (
          <button key={i} type="button" aria-label={`Cover: ${c.what}`} aria-describedby="covers-how" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` }}
            onPointerDown={(e) => down(e, c)} onPointerMove={(e) => move(e, i)} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }} onKeyDown={(e) => key(e, i)}
            className="absolute cursor-move touch-none bg-black text-[11px] font-semibold leading-tight text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400">
            <span className="pointer-events-none block overflow-hidden">{c.what}</span>
            <span data-size="1" className="absolute bottom-0 right-0 flex h-11 w-11 translate-x-1/2 translate-y-1/2 cursor-nwse-resize touch-none items-center justify-center"><span className="pointer-events-none h-4 w-4 rounded-full border-2 border-white bg-brand-600" /></span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-outline btn-sm" onClick={() => onChange([...covers, { what: "Another number", x: 0.35, y: 0.45, w: 0.3, h: 0.1 }])}>Add a cover</button>
        {covers.length > TO_COVER.length && <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(covers.slice(0, -1))}>Remove the last one</button>}
      </div>
    </div>
  );
}
