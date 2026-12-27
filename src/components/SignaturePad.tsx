"use client";
import { useRef, useState, type PointerEvent } from "react";

const [W, H] = [600, 180];

/** Draw a signature with a finger, pen or mouse. Optional: the typed name signs on its own, so the keyboard is enough. */
export default function SignaturePad({ name }: { name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState("");
  const pen = () => canvas.current!.getContext("2d")!;
  const spot = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height] as const;
  };
  const moved = useRef(false); // a tap leaves nothing on the canvas, and an empty picture is no signature
  const stop = () => { if (moved.current) setDrawn(canvas.current!.toDataURL("image/png")); };
  return (
    <div>
      <input type="hidden" name={name} value={drawn} />
      <canvas
        ref={canvas} width={W} height={H} aria-hidden
        className="block w-full max-w-md touch-none rounded-xl border border-ink-200 bg-white"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const c = pen();
          Object.assign(c, { lineWidth: 3, lineCap: "round", lineJoin: "round", strokeStyle: getComputedStyle(e.currentTarget).color });
          moved.current = false;
          c.beginPath();
          c.moveTo(...spot(e));
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          pen().lineTo(...spot(e));
          pen().stroke();
          moved.current = true;
        }}
        onPointerUp={stop} onPointerCancel={stop}
      />
      {drawn && <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => { pen().clearRect(0, 0, W, H); setDrawn(""); }}>Clear signature</button>}
    </div>
  );
}
