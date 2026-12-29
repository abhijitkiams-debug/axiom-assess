/**
 * Marks kept on the phone until they are sent (time-and-exit FR-C3). In the browser only. Every mark goes through here, so one whose answer
 * got lost is sent again with the same key. Each carries whose it is: only its own person sends it.
 * public/attendance-offline.html writes the same list when the page itself can't load.
 */
export type Place = { lat: number; lng: number; accuracy: number };
/** `at`: when it was pressed, by the phone. `refused`: the answer, once there is one that sending again won't change. */
export type Kept = { key: string; who: string; way: "IN" | "OUT"; at: string; place: Place | null; refused?: string };

const QUEUE = "attendance:queue";
/** Who marks on this phone, for the page without signal. Gone once someone else has to sign in. */
export const ME = "attendance:me";
const SHIFT = 16 * 3_600_000; // an In this long ago has no Out coming

function all(): Kept[] {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(QUEUE) ?? "[]");
    return Array.isArray(x) ? x.filter((k): k is Kept => !!k && typeof k === "object" && typeof k.key === "string" && typeof k.who === "string" && typeof k.at === "string" && (k.way === "IN" || k.way === "OUT")) : [];
  } catch { return []; }
}
/** False when the phone won't keep it. */
export function save(name: string, x: unknown): boolean {
  try { localStorage.setItem(name, JSON.stringify(x)); return true; } catch { return false; }
}
export const forget = (name: string) => { try { localStorage.removeItem(name); } catch { /* nothing was kept */ } };

export const kept = (who: string) => all().filter((k) => k.who === who).sort((a, b) => (a.at < b.at ? -1 : 1));
export const keep = (x: Kept) => save(QUEUE, [...all(), x]);
export const drop = (keys: string[]) => save(QUEUE, all().filter((k) => !keys.includes(k.key)));

/** What the button does next, counting what still waits here. */
export function nextHere(next: "IN" | "OUT", mine: Kept[], now = Date.now()): "IN" | "OUT" {
  const last = mine.filter((k) => !k.refused).at(-1);
  return !last ? next : last.way === "IN" && now - Date.parse(last.at) < SHIFT ? "OUT" : "IN";
}

type Sent = { state: "sent" | "waiting" | "signin"; refused: string | null };
/** Sends what this person has waiting. `fresh`: the one pressed just now, which gets the server's time. */
export async function send(who: string, fresh?: string): Promise<Sent> {
  const mine = kept(who).filter((k) => !k.refused).slice(0, 50);
  if (!mine.length) return { state: "sent", refused: null };
  let res: Response;
  try {
    res = await fetch("/api/attendance/mark", {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ marks: mine.map(({ key, way, at, place }) => ({ who, key, way, place, waitedSince: key === fresh ? null : at })) }),
    });
  } catch { return { state: "waiting", refused: null }; }
  if (res.status === 401) return { state: "signin", refused: null };
  const said = res.ok ? ((await res.json().catch(() => null)) as { results?: { key: string; ok: boolean; error?: string }[] } | null)?.results : undefined;
  if (!Array.isArray(said)) return { state: "waiting", refused: null };
  const no = new Map(said.filter((r) => !r.ok).map((r) => [r.key, r.error ?? "This mark wasn’t taken."])), done = said.filter((r) => r.ok || r.key === fresh).map((r) => r.key);
  save(QUEUE, all().filter((k) => !done.includes(k.key)).map((k) => (no.has(k.key) ? { ...k, place: null, refused: no.get(k.key) } : k)));
  return { state: "sent", refused: (fresh && no.get(fresh)) || null };
}
