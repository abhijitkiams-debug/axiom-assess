"use client";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Figure from "./Figure";
import { Proctor, type ProctorStatus } from "@/lib/proctor-client";
import { BANNER, tabWarning } from "@/lib/proctor-messages";
import { isSplitWindow } from "@/lib/split-window";
import Stem from "@/components/Stem";
import type { ProctoringConfig } from "@/lib/engine/config";
import type { Figure as FigureSpec, QOption } from "@/lib/bank/types";
import { CATEGORY_LABEL, type Category } from "@/lib/bank/types";

interface PaperItem {
  n: number;
  id: string;
  category: Category;
  section?: string; // DSA + LLD section heading
  stem: string;
  figure: FigureSpec | null;
  options: QOption[];
}
type Answers = Record<string, { a: string | null; f?: boolean; t?: number }>;

interface Props {
  attemptId: string;
  title: string;
  paper: PaperItem[];
  initialAnswers: Answers;
  initialIndex: number;
  deadline: number;
  serverNow: number;
  proctoring: ProctoringConfig;
  candidateName: string;
}

const KEYS = ["a", "b", "c", "d", "e"];

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function TestRoom({ attemptId, title, paper, initialAnswers, initialIndex, deadline: initialDeadline, serverNow, proctoring, candidateName }: Props) {
  const router = useRouter();
  const [idx, setIdx] = useState(Math.min(initialIndex, paper.length - 1));
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [deadline, setDeadline] = useState(initialDeadline);
  const offset = useRef(serverNow - Date.now()); // server clock − client clock
  const [now, setNow] = useState(Date.now() + offset.current);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);
  const [needFullscreen, setNeedFullscreen] = useState(false);
  const [split, setSplit] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [pStatus, setPStatus] = useState<ProctorStatus | null>(null);
  const [violations, setViolations] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [tabWarn, setTabWarn] = useState<1 | 2 | null>(null);
  const faceUnavailSent = useRef(false);
  const flashTimer = useRef<number | undefined>(undefined);
  const tabWarnOpen = useRef(false);
  const wasSplit = useRef(false); // survives the handler effect re-running on every answer
  const tabPending = useRef(false); // TAB_HIDDEN post failed offline; re-sent once on "online"

  const video = useRef<HTMLVideoElement>(null);
  const proctor = useRef<Proctor | null>(null);
  const queue = useRef<Map<string, object>>(new Map());
  const qStart = useRef(Date.now());
  const timeSpent = useRef<Record<string, number>>(Object.fromEntries(Object.entries(initialAnswers).map(([k, v]) => [k, v.t ?? 0])));
  const endedRef = useRef(false);
  const storageKey = `iqp-attempt-${attemptId}`;

  const q = paper[idx];
  const remaining = deadline - now;
  const answeredCount = useMemo(() => paper.filter((p) => answers[p.id]?.a).length, [paper, answers]);
  const flaggedCount = useMemo(() => paper.filter((p) => answers[p.id]?.f).length, [paper, answers]);

  /* ------------------------- server sync ------------------------- */
  const post = useCallback(async (path: string, body?: object) => {
    const res = await fetch(`/api/attempts/${attemptId}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}), keepalive: path === "event" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) {
      endedRef.current = true;
      setEnded(data.status ?? "ENDED");
    }
    if (!res.ok) throw Object.assign(new Error(data.error ?? "That didn't go through. Try again."), { status: res.status });
    return data;
  }, [attemptId]);

  const flush = useCallback(async () => {
    for (const [qid, body] of Array.from(queue.current.entries())) {
      try {
        await post("answer", body);
        queue.current.delete(qid);
        setOnline(true);
      } catch (e) {
        if ((e as { status?: number }).status === 400) queue.current.delete(qid);
        else { setOnline(false); break; }
      }
    }
    setPending(queue.current.size);
    try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(queue.current))); } catch { /* ignore */ }
  }, [post, storageKey]);

  // restore unsent answers from a previous crash/offline period
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, { qid: string; optionId: string | null; flagged?: boolean }>;
      for (const [k, v] of Object.entries(saved)) queue.current.set(k, v);
      if (queue.current.size) {
        setAnswers((prev) => {
          const next = { ...prev };
          for (const v of Object.values(saved)) next[v.qid] = { a: v.optionId, f: v.flagged };
          return next;
        });
        flush();
      }
    } catch { /* ignore */ }
  }, [flush, storageKey]);

  const report = useCallback(async (type: string, message?: string, withSnapshot = false) => {
    if (endedRef.current) return undefined;
    const snapshot = withSnapshot ? proctor.current?.snapshot() ?? null : null;
    try {
      const r = await post("event", { type, message, snapshot });
      if (r.terminated) {
        endedRef.current = true;
        setEnded("TERMINATED");
      } else if (typeof r.violations === "number") setViolations(r.violations);
      return r as { ignored?: boolean; terminated?: boolean; warning?: 1 | 2 | null };
    } catch { /* offline — heartbeat recovers */ }
    return undefined;
  }, [post]);

  const flash = useCallback((m: string) => {
    setWarning(m);
    clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setWarning(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  useEffect(() => { tabWarnOpen.current = tabWarn !== null; }, [tabWarn]);

  const accrueTime = useCallback(() => {
    const id = paper[idx]?.id;
    if (!id) return;
    timeSpent.current[id] = (timeSpent.current[id] ?? 0) + (Date.now() - qStart.current);
    qStart.current = Date.now();
  }, [idx, paper]);

  const save = useCallback((qid: string, patch: { a?: string | null; f?: boolean }) => {
    accrueTime();
    setAnswers((prev) => {
      const cur = prev[qid] ?? { a: null };
      const next = { ...cur, ...patch };
      queue.current.set(qid, { qid, optionId: next.a ?? null, flagged: !!next.f, ms: Math.round(timeSpent.current[qid] ?? 0), index: idx });
      setPending(queue.current.size);
      return { ...prev, [qid]: next };
    });
    setTimeout(flush, 0);
  }, [accrueTime, flush, idx]);

  const go = useCallback((i: number) => {
    accrueTime();
    setIdx(Math.max(0, Math.min(paper.length - 1, i)));
  }, [accrueTime, paper.length]);

  const submit = useCallback(async (auto = false) => {
    if (submitting) return;
    setSubmitting(true);
    accrueTime();
    await flush();
    try {
      await post("submit");
    } catch { /* if already ended the results page will explain */ }
    endedRef.current = true;
    proctor.current?.stop();
    try { localStorage.removeItem(storageKey); } catch { /* ignore */ }
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    router.replace(`/me/results/${attemptId}${auto ? "?auto=1" : ""}`);
  }, [accrueTime, attemptId, flush, post, router, storageKey, submitting]);

  /* ------------------------- timers ------------------------- */
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset.current), 500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (remaining <= 0 && !endedRef.current && !submitting) submit(true);
  }, [remaining, submit, submitting]);
  useEffect(() => {
    const beat = async () => {
      try {
        const r = await post("heartbeat");
        offset.current = r.serverNow - Date.now();
        setDeadline(r.deadline);
        setOnline(true);
        if (r.status !== "IN_PROGRESS") {
          endedRef.current = true;
          setEnded(r.status);
        }
        flush();
      } catch {
        setOnline(false);
      }
    };
    const t = setInterval(beat, 20_000);
    return () => clearInterval(t);
  }, [post, flush]);

  /* ------------------------- proctoring ------------------------- */
  useEffect(() => {
    if (!proctoring.webcam && !proctoring.microphone) return;
    const p = new Proctor(proctoring, video.current!, (type, msg) => { report(type, msg, true); if (BANNER[type]) flash(BANNER[type]); }, setPStatus);
    proctor.current = p;
    p.start().catch((e) => {
      setMediaError(e instanceof Error ? e.message : "Camera/microphone unavailable");
      report(proctoring.webcam ? "CAMERA_LOST" : "MIC_LOST", "Could not start media devices");
    });
    let snapTimer: number | undefined;
    if (proctoring.webcam && proctoring.snapshotIntervalSec > 0) {
      snapTimer = window.setInterval(() => report("SNAPSHOT", undefined, true), proctoring.snapshotIntervalSec * 1000);
      window.setTimeout(() => report("SNAPSHOT", "Start of session", true), 4000);
    }
    return () => {
      clearInterval(snapTimer);
      p.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FR-004: detector fell back to brightness-only after the start; record once
  useEffect(() => {
    if (!proctoring.webcam || pStatus?.detector !== "luminance" || faceUnavailSent.current) return;
    faceUnavailSent.current = true;
    report("FACE_DETECTION_UNAVAILABLE", "Face detection unavailable", true);
    flash(BANNER.FACE_DETECTION_UNAVAILABLE);
  }, [pStatus?.detector, proctoring.webcam, report, flash]);

  useEffect(() => {
    const sendStrike = async (type: "TAB_HIDDEN" | "WINDOW_SPLIT", msg: string) => {
      const r = await report(type, msg);
      if (!r) {
        if (!endedRef.current && type === "TAB_HIDDEN") tabPending.current = true;
        return;
      }
      if (r.warning === 1 || r.warning === 2) setTabWarn(r.warning);
    };
    const sendTabHidden = () => sendStrike("TAB_HIDDEN", "Page hidden");
    // Split screen (specs/bugs/split-screen-half-face): one strike each time the window becomes narrower than the screen.
    const onSize = () => {
      if (!proctoring.fullscreen || endedRef.current) return;
      const now = isSplitWindow(window.outerWidth, window.screen.availWidth);
      if (now && !wasSplit.current) sendStrike("WINDOW_SPLIT", `Window ${window.outerWidth}px of ${window.screen.availWidth}px screen`);
      wasSplit.current = now;
      setSplit(now);
    };
    onSize();
    const sizeTimer = window.setInterval(onSize, 2000);
    const onVis = () => {
      if (document.hidden && !endedRef.current) sendTabHidden();
    };
    const onBlur = () => !endedRef.current && !document.hidden && report("WINDOW_BLUR", "Window lost focus");
    const onFs = () => {
      if (!proctoring.fullscreen || endedRef.current) return;
      if (!document.fullscreenElement) {
        report("FULLSCREEN_EXIT", "Exited full-screen", true);
        setNeedFullscreen(true);
      } else setNeedFullscreen(false);
    };
    const onClip = (e: ClipboardEvent) => {
      if (!proctoring.blockCopyPaste) return;
      e.preventDefault();
      report("COPY_PASTE", `${e.type} blocked`);
      flash("Copy and paste are off during the test.");
    };
    const onCtx = (e: MouseEvent) => {
      if (!proctoring.blockCopyPaste) return;
      e.preventDefault();
      report("CONTEXT_MENU", "Right-click blocked");
    };
    const onKey = (e: KeyboardEvent) => {
      if (tabWarnOpen.current) return;
      const k = e.key.toLowerCase();
      const devtools = k === "f12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(k)) || ((e.ctrlKey || e.metaKey) && ["u", "p", "s"].includes(k));
      if (devtools && proctoring.blockCopyPaste) {
        e.preventDefault();
        report("DEVTOOLS_KEY", `Shortcut ${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.shiftKey ? "Shift+" : ""}${e.key}`);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const cur = paper[idx];
      const n = Number(k);
      if (n >= 1 && n <= cur.options.length) save(cur.id, { a: cur.options[n - 1].id });
      else if (KEYS.includes(k) && KEYS.indexOf(k) < cur.options.length) save(cur.id, { a: cur.options[KEYS.indexOf(k)].id });
      else if (k === "arrowright" || k === "n") go(idx + 1);
      else if (k === "arrowleft" || k === "p") go(idx - 1);
      else if (k === "f") save(cur.id, { f: !answers[cur.id]?.f });
    };
    const onOffline = () => { setOnline(false); report("OFFLINE", "Browser went offline"); };
    const onOnline = () => {
      setOnline(true);
      flush();
      if (tabPending.current) { tabPending.current = false; sendTabHidden(); }
    };
    const onUnload = (e: BeforeUnloadEvent) => { if (!endedRef.current) { e.preventDefault(); e.returnValue = ""; } };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", onSize);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("copy", onClip);
    document.addEventListener("cut", onClip);
    document.addEventListener("paste", onClip);
    document.addEventListener("contextmenu", onCtx);
    window.addEventListener("keydown", onKey);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onSize);
      window.clearInterval(sizeTimer);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("copy", onClip);
      document.removeEventListener("cut", onClip);
      document.removeEventListener("paste", onClip);
      document.removeEventListener("contextmenu", onCtx);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [answers, flash, flush, go, idx, paper, proctoring, report, save]);

  // initial full-screen + multi-display check
  useEffect(() => {
    if (proctoring.fullscreen && !document.fullscreenElement) setNeedFullscreen(true);
    const scr = window.screen as Screen & { isExtended?: boolean };
    if (scr.isExtended) report("MULTI_DISPLAY", "Extended display detected");
  }, [proctoring.fullscreen, report]);

  /* ------------------------- render ------------------------- */
  const lowTime = remaining < 5 * 60_000;
  const cur = answers[q.id];
  const hasFigureOptions = q.options.some((o) => o.figure);

  if (ended) {
    return (
      <div className="flex min-h-[80vh] items-center justify-center px-6">
        <div className="card max-w-md p-10 text-center">
          <h1 className="font-display text-2xl font-semibold">{ended === "TERMINATED" ? "This test has ended" : ended === "AUTO_SUBMITTED" ? "Time's up" : "Done"}</h1>
          <p className="mt-3 text-sm text-ink-500">{ended === "TERMINATED" ? "Your answers so far are saved. A person on the hiring team will review what happened." : "Your answers are in. Thank you for your time. The hiring team will take it from here."}</p>
          <button className="btn-primary mt-6" onClick={() => { proctor.current?.stop(); router.replace(`/me/results/${attemptId}`); }}>Continue</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-61px)] select-none flex-col bg-ink-50">
      {/* top bar */}
      <div className="sticky top-0 z-20 border-b border-ink-100 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{title}</div>
            <div className="mt-1 flex items-center gap-3">
              <div className="h-1.5 w-40 overflow-hidden rounded-full bg-ink-100"><div className="h-full bg-brand-500 transition-all" style={{ width: `${(answeredCount / paper.length) * 100}%` }} /></div>
              <span className="text-xs tabular-nums text-ink-500">{answeredCount}/{paper.length} answered{flaggedCount ? ` · ${flaggedCount} flagged` : ""}</span>
            </div>
          </div>
          <div className="hidden items-center gap-2 text-xs md:flex">
            <span className={`rounded-full px-2.5 py-1 font-medium ${online ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{online ? (pending ? "Saving…" : "All answers saved") : "Offline. Answers will send when you're back"}</span>
            {(proctoring.webcam || proctoring.microphone) && (
              <span className={`rounded-full px-2.5 py-1 font-medium ${pStatus?.faces === 1 || pStatus?.detector === "luminance" ? "bg-ink-100 text-ink-600" : "bg-rose-50 text-rose-700"}`}>
                {proctoring.webcam ? (pStatus?.faces === null || pStatus?.faces === undefined ? "Camera…" : pStatus.faces === 1 ? "Face ✓" : pStatus.faces === 0 ? "No face" : `${pStatus.faces} faces`) : "Mic on"}
                {violations > 0 && ` · ${violations} flag${violations > 1 ? "s" : ""}`}
              </span>
            )}
          </div>
          <div className={`rounded-xl px-4 py-2 font-mono text-lg font-semibold tabular-nums ${lowTime ? "animate-pulse bg-rose-600 text-white" : "bg-ink-900 text-white"}`} aria-live="polite" aria-label="Time remaining">{fmt(remaining)}</div>
          <button className="btn-primary" onClick={() => setConfirmOpen(true)}>Submit</button>
        </div>
      </div>

      {warning && <div role="alert" className="bg-amber-500 py-2 text-center text-sm font-semibold text-white">{warning}</div>}
      {mediaError && <div className="bg-rose-600 py-2 text-center text-sm font-semibold text-white">Your camera or microphone isn&apos;t working. Allow access in the address bar, then reload. Your answers are saved.</div>}

      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_300px]">
        {/* question */}
        <section className="card flex flex-col p-6 md:p-8">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="font-display text-3xl font-semibold text-ink-900">{q.n}</span>
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-400">of {paper.length} · {q.section ?? CATEGORY_LABEL[q.category]}</span>
            </div>
            <button className={`btn-sm ${cur?.f ? "btn bg-amber-100 text-amber-800" : "btn-ghost"}`} onClick={() => save(q.id, { f: !cur?.f })} aria-pressed={!!cur?.f}>
              ⚑ {cur?.f ? "Marked" : "Mark for later"}
            </button>
          </div>
          <Stem text={q.stem} className="space-y-2 text-[17px] leading-relaxed text-ink-800" />
          {q.figure && (
            <div className="mt-6 rounded-2xl bg-ink-50 p-5">
              <Figure spec={q.figure} size={q.figure.kind === "matrix" ? 270 : 160} uid={`f-${q.id}`} />
            </div>
          )}
          <div role="radiogroup" aria-label="Answer options" className={`mt-6 grid gap-3 ${hasFigureOptions ? "grid-cols-2 sm:grid-cols-5" : "sm:grid-cols-1"}`}>
            {q.options.map((o, i) => {
              const sel = cur?.a === o.id;
              return (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={sel}
                  onClick={() => save(q.id, { a: sel ? null : o.id })}
                  className={`group flex items-center gap-4 rounded-2xl border-2 px-4 py-3 text-left transition ${hasFigureOptions ? "flex-col" : ""} ${sel ? "border-brand-500 bg-brand-50 shadow-sm" : "border-ink-100 bg-white hover:border-ink-300"}`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${sel ? "bg-brand-600 text-white" : "bg-ink-100 text-ink-500 group-hover:bg-ink-200"}`}>{String.fromCharCode(65 + i)}</span>
                  {o.figure ? <Figure spec={o.figure} size={88} uid={`o-${q.id}-${o.id}`} /> : <span className="text-[15px] text-ink-800">{o.text}</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-auto flex items-center justify-between gap-3 pt-8">
            <button className="btn-outline" onClick={() => go(idx - 1)} disabled={idx === 0}>← Previous</button>
            <span className="hidden text-xs text-ink-400 md:block">Shortcuts: 1–5 or A–E to answer · ← → to move · F to mark</span>
            {idx < paper.length - 1 ? <button className="btn-dark" onClick={() => go(idx + 1)}>Next →</button> : <button className="btn-primary" onClick={() => setConfirmOpen(true)}>Review & submit</button>}
          </div>
        </section>

        {/* sidebar */}
        <aside className="space-y-4">
          {proctoring.webcam && (
            <div className="card overflow-hidden">
              <div className="relative aspect-[4/3] bg-ink-900">
                <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-white"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />REC</span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 text-[11px] text-ink-500">
                <span>{candidateName}</span>
                {proctoring.microphone && <span className="flex h-2 w-16 overflow-hidden rounded-full bg-ink-100"><span className="h-full bg-mint-500 transition-all" style={{ width: `${Math.round((pStatus?.audioLevel ?? 0) * 100)}%` }} /></span>}
              </div>
            </div>
          )}
          {!proctoring.webcam && proctoring.microphone && <video ref={video} className="hidden" />}
          {!proctoring.webcam && !proctoring.microphone && <video ref={video} className="hidden" />}
          <div className="card p-4">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-500">Questions</div>
            <div className="grid grid-cols-6 gap-1.5">
              {paper.map((p, i) => {
                const a = answers[p.id];
                const heading = p.section && p.section !== paper[i - 1]?.section ? p.section : null;
                return (
                  <Fragment key={p.id}>
                  {heading && <div className="col-span-6 mt-2 text-[11px] font-semibold uppercase tracking-wider text-brand-700 first:mt-0">{heading}</div>}
                  <button
                    onClick={() => go(i)}
                    aria-label={`Question ${i + 1}${a?.a ? ", answered" : ""}${a?.f ? ", marked" : ""}`}
                    className={`relative h-9 rounded-lg text-xs font-semibold tabular-nums transition ${i === idx ? "ring-2 ring-brand-500 ring-offset-1" : ""} ${a?.a ? "bg-ink-900 text-white" : "bg-ink-100 text-ink-600 hover:bg-ink-200"}`}
                  >
                    {i + 1}
                    {a?.f && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white" />}
                  </button>
                  </Fragment>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-ink-500">
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-ink-900" /> Answered</span>
              <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-ink-100" /> Not answered</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Marked</span>
            </div>
          </div>
        </aside>
      </div>

      {split && !needFullscreen && !confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/85 p-6 backdrop-blur" role="dialog" aria-modal="true" aria-labelledby="split-title">
          <div className="card max-w-md p-8 text-center">
            <h2 id="split-title" className="font-display text-2xl font-semibold">Make the test window full size</h2>
            <p className="mt-2 text-sm text-ink-500">The test can’t share the screen with other windows. This was noted, and the timer is still running.</p>
            <button className="btn-primary mt-6" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>Return to full screen</button>
          </div>
        </div>
      )}

      {needFullscreen && !confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/85 p-6 backdrop-blur">
          <div className="card max-w-md p-8 text-center">
            <h2 className="font-display text-2xl font-semibold">Back to full screen</h2>
            <p className="mt-2 text-sm text-ink-500">This test runs in full screen. Leaving it was noted, and the timer is still running.</p>
            <button className="btn-primary mt-6" onClick={() => document.documentElement.requestFullscreen().then(() => setNeedFullscreen(false)).catch(() => {})}>Return to full screen</button>
          </div>
        </div>
      )}

      {tabWarn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/70 p-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="tab-warning-title">
          <div className="card w-full max-w-md p-8">
            <h2 id="tab-warning-title" className="font-display text-2xl font-semibold">{tabWarning(tabWarn).title}</h2>
            <p className="mt-4 text-sm text-ink-500">{tabWarning(tabWarn).body}</p>
            <div className="mt-6 flex justify-end">
              <button className="btn-primary" autoFocus onClick={() => setTabWarn(null)}>I understand</button>
            </div>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/70 p-6 backdrop-blur-sm" role="dialog" aria-modal="true">
          <div className="card w-full max-w-md p-8">
            <h2 className="font-display text-2xl font-semibold">Submit your answers?</h2>
            <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-ink-50 p-3"><dt className="text-[11px] uppercase text-ink-500">Answered</dt><dd className="font-display text-2xl font-semibold">{answeredCount}</dd></div>
              <div className="rounded-xl bg-ink-50 p-3"><dt className="text-[11px] uppercase text-ink-500">Unanswered</dt><dd className="font-display text-2xl font-semibold">{paper.length - answeredCount}</dd></div>
              <div className="rounded-xl bg-ink-50 p-3"><dt className="text-[11px] uppercase text-ink-500">Marked</dt><dd className="font-display text-2xl font-semibold">{flaggedCount}</dd></div>
            </dl>
            <p className="mt-4 text-sm text-ink-500">You have {fmt(remaining)} left. After you submit, you can&apos;t change your answers.</p>
            {pending > 0 && <p className="mt-2 text-sm text-amber-700">{pending} {pending === 1 ? "answer is" : "answers are"} still saving. We&apos;ll finish before submitting.</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirmOpen(false)} disabled={submitting}>Keep working</button>
              <button className="btn-primary" onClick={() => submit(false)} disabled={submitting}>{submitting ? "Submitting…" : "Submit now"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
