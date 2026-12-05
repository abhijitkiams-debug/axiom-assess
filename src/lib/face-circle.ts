/** Face box in video-frame pixels. */
export type FaceBox = { x: number; y: number; w: number; h: number };

/**
 * True when one face sits inside the Photo step's guide circle (specs/bugs/face-photo-stale).
 * The preview shows the centre 4:3 of the frame (object-cover); the circle is centred there,
 * its diameter 60% of the visible height. The face must be near the centre and fill the circle
 * reasonably: not tiny (too far away), not much bigger than it (too close).
 */
export function faceInCircle(b: FaceBox, vw: number, vh: number): boolean {
  if (!(Number.isFinite(vw) && Number.isFinite(vh) && vw > 0 && vh > 0)) return false;
  const visibleH = Math.min(vw, (vh * 4) / 3) * 0.75;
  const d = visibleH * 0.6;
  const offset = Math.hypot(b.x + b.w / 2 - vw / 2, b.y + b.h / 2 - vh / 2);
  return offset <= 0.25 * d && b.w >= 0.3 * d && b.w <= 1.25 * d;
}

/** The face box touches an edge of the frame, so part of the face is out of view (specs/bugs/split-screen-half-face). */
export function faceCutOff(b: FaceBox, vw: number, vh: number): boolean {
  if (!(Number.isFinite(vw) && Number.isFinite(vh) && vw > 0 && vh > 0)) return false;
  const mx = vw * 0.01, my = vh * 0.01;
  return b.x <= mx || b.y <= my || b.x + b.w >= vw - mx || b.y + b.h >= vh - my;
}
