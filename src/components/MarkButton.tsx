"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import type { ActionResult } from "@/app/console/actions";
import { Notice } from "@/components/forms";
import { drop, forget, keep, kept, ME, nextHere, save, send, type Kept, type Place } from "@/lib/attendance/queue";

const HERE = "/my/attendance";
const when = (at: string) => new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const SAID = { IN: "In", OUT: "Out" } as const;

/** Where the phone is now; null when it won't say. Only ever asked when the button is pressed (D10). */
const whereNow = () => new Promise<Place | null>((done) => {
  if (!navigator.geolocation) return done(null);
  setTimeout(() => done(null), 20_000); // the browser's own limit doesn't run while its question waits for an answer
  navigator.geolocation.getCurrentPosition(({ coords: c }) => done({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }), () => done(null), { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 });
});

/** The one button (FR-C2). A mark is kept on the phone first and leaves it once the server has it (FR-C3). `next` null: no button for this person today. */
export default function MarkButton({ who, next, place }: { who: string; next: "IN" | "OUT" | null; place: boolean }) {
  const router = useRouter();
  const [mine, setMine] = useState<Kept[]>([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<ActionResult>();
  const [refreshing, refresh] = useTransition();

  const flush = useCallback(async (fresh?: string) => {
    const had = kept(who).some((k) => !k.refused), r = await send(who, fresh);
    setMine(kept(who));
    if (r.state === "sent" && had) refresh(() => router.refresh());
    return r;
  }, [who, router]);

  useEffect(() => {
    // Location is allowed for this address only, and a browser goes by the address it loaded, not by where a link led.
    const [loaded] = performance.getEntriesByType("navigation");
    if (place && loaded && new URL(loaded.name).pathname !== HERE) return location.reload();
    if (next) save(ME, { who, next, place, at: new Date().toISOString() }); else forget(ME);
    navigator.serviceWorker?.register("/attendance-sw.js", { scope: HERE }).catch(() => undefined); // without it, marking still works with signal
    setMine(kept(who));
    const go = () => void flush();
    go();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [who, next, place, flush]);

  const way = next && nextHere(next, mine);
  async function press() {
    if (!way) return;
    const key = crypto.randomUUID(), at = new Date().toISOString();
    setNote(undefined);
    setBusy(place ? "Finding where you are…" : "Saving…");
    const point = place ? await whereNow() : null;
    if (!keep({ key, who, way, at, place: point })) {
      setBusy("");
      return setNote({ error: "This browser doesn’t let the page keep your mark, so it wasn’t made. Allow site data for this page, or use another browser." });
    }
    setBusy("Saving…");
    const r = await flush(key);
    setBusy("");
    const nowhere = place && !point ? " Your location wasn’t sent, and HR sees that. Allow location for this page in your browser." : "";
    setNote(r.refused ? { error: r.refused }
      : r.state === "sent" ? { ok: true, message: `Marked ${SAID[way]}.${nowhere}` }
      : r.state === "signin" ? { error: "You’re signed out. Your mark is kept on this phone. Sign in again to send it." }
      : { ok: true, message: `No signal. Your mark is kept on this phone and is sent when you open this page with signal.${nowhere}` });
  }

  const waits = mine.filter((k) => !k.refused), no = mine.filter((k) => k.refused);
  return (
    <div className="space-y-4">
      {way && <button type="button" onClick={press} disabled={!!busy || refreshing} className="btn-primary w-full py-4 text-base sm:w-64">{busy || `Mark ${SAID[way]}`}</button>}
      <Notice state={note} />
      {!busy && waits.length > 0 && (
        <div role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <p>Kept on this phone, not sent yet: {waits.map((k) => `${SAID[k.way]} ${when(k.at)}`).join(", ")}.</p>
          <button type="button" className="btn-outline btn-sm mt-2" onClick={() => void flush()}>Send now</button>
        </div>
      )}
      {no.length > 0 && (
        <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <ul className="space-y-1">{no.map((k) => <li key={k.key} className="break-words">{SAID[k.way]} {when(k.at)} wasn’t taken: {k.refused}</li>)}</ul>
          <button type="button" className="btn-outline btn-sm mt-2" onClick={() => { drop(no.map((k) => k.key)); setMine(kept(who)); }}>Remove from this phone</button>
        </div>
      )}
    </div>
  );
}
