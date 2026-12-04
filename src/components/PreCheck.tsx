"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Proctor, type ProctorStatus } from "@/lib/proctor-client";
import { FACE_DETECTION_MISSING_PRECHECK } from "@/lib/proctor-messages";
import type { ProctoringConfig } from "@/lib/engine/config";

type Check = { label: string; state: "pending" | "ok" | "warn" | "fail"; detail?: string };

interface Props {
  assessment: { id: string; title: string; instructions: string; durationMinutes: number; questionCount: number; negativeMarking: number; open: boolean };
  proctoring: ProctoringConfig;
  candidateName: string;
  existing: { id: string; status: string } | null;
}

const STEPS = ["Rules", "Setup", "Photo", "Start"];

/** Plain-words reason a camera or mic didn't start, from the browser's error name. */
function deviceError(name: string, device: "camera" | "microphone") {
  if (name === "NotAllowedError") return `Blocked. Click the ${device} icon in the address bar and choose Allow.`;
  if (name === "NotFoundError") return `No ${device} found. Check it's connected.`;
  return `Didn't start. Close other apps using it, then check again.`;
}

export default function PreCheck({ assessment, proctoring, candidateName, existing }: Props) {
  const router = useRouter();
  const resuming = existing?.status === "IN_PROGRESS";
  const [step, setStep] = useState(0);
  const [agree, setAgree] = useState(false);
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [status, setStatus] = useState<ProctorStatus | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [nameOk, setNameOk] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const proctor = useRef<Proctor | null>(null);

  const setCheck = (k: string, c: Check) => setChecks((p) => ({ ...p, [k]: c }));

  useEffect(() => () => proctor.current?.stop(), []);

  async function runChecks() {
    setChecks({});
    setCheck("browser", { label: "Browser", state: navigator.mediaDevices && document.fullscreenEnabled !== undefined ? "ok" : "fail", detail: navigator.userAgent.match(/(Chrome|Firefox|Edg|Safari)\/[\d.]+/)?.[0] });
    setCheck("secure", { label: "Secure connection", state: window.isSecureContext ? "ok" : "fail", detail: window.isSecureContext ? undefined : "Open the test link starting with https://" });
    if (proctoring.fullscreen) setCheck("fullscreen", { label: "Full screen", state: document.fullscreenEnabled ? "ok" : "fail", detail: document.fullscreenEnabled ? undefined : "Use the latest Chrome or Edge" });
    const scr = window.screen as Screen & { isExtended?: boolean };
    setCheck("display", { label: "One screen", state: scr.isExtended ? "warn" : "ok", detail: scr.isExtended ? "Unplug extra monitors before you start" : undefined });
    // network latency
    const t0 = performance.now();
    try {
      await fetch("/api/ping", { cache: "no-store" });
      const ms = Math.round(performance.now() - t0);
      setCheck("network", { label: "Internet", state: ms < 800 ? "ok" : "warn", detail: ms < 800 ? undefined : "Slow. Move closer to your Wi-Fi if you can" });
    } catch {
      setCheck("network", { label: "Internet", state: "fail", detail: "Can't reach us. Check your connection" });
    }
    if (proctoring.webcam || proctoring.microphone) {
      proctor.current?.stop();
      const p = new Proctor(proctoring, video.current!, () => {}, setStatus);
      proctor.current = p;
      try {
        await p.start();
        if (proctoring.webcam) setCheck("camera", { label: "Camera", state: "ok" });
        if (proctoring.microphone) setCheck("mic", { label: "Microphone", state: "ok" });
      } catch (e) {
        const msg = e instanceof Error ? e.name : "Error";
        if (proctoring.webcam) setCheck("camera", { label: "Camera", state: "fail", detail: deviceError(msg, "camera") });
        if (proctoring.microphone) setCheck("mic", { label: "Microphone", state: "fail", detail: deviceError(msg, "microphone") });
      }
    }
  }

  useEffect(() => {
    if (step === 1) runChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const faceOk = !proctoring.webcam || status?.faces === 1;
  const inCircle = status?.faces === 1 && status.inCircle;
  const blocking = Object.values(checks).some((c) => c.state === "fail");
  const checksDone = Object.keys(checks).length >= 4 + (proctoring.webcam ? 1 : 0) + (proctoring.microphone ? 1 : 0) - (proctoring.fullscreen ? 0 : 1);

  async function begin() {
    setBusy(true);
    setError("");
    try {
      if (proctoring.fullscreen && !document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => {});
      const res = await fetch("/api/attempts/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assessmentId: assessment.id, identityPhoto: photo, systemCheck: Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, v.state])) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Your test didn't start. Check your connection and try again.");
      proctor.current?.stop();
      router.push(`/me/attempt/${data.attemptId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Your test didn't start. Check your connection and try again.");
      setBusy(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }

  const needIdentity = proctoring.identityCheck && !resuming;
  const steps = needIdentity ? STEPS : STEPS.filter((s) => s !== "Photo");
  const current = steps[step];

  if (existing && !resuming) {
    return (
      <div className="card p-10 text-center">
        <h1 className="font-display text-2xl font-semibold">You’ve already taken this test.</h1>
        <p className="mt-2 text-sm text-ink-500">Each test can be taken once. Your answers are with the hiring team.</p>
        <a href="/me" className="btn-primary mt-6">Back to home</a>
      </div>
    );
  }

  return (
    <div>
      <div className="kicker mb-2">{resuming ? "Continue your test" : "Before you start"}</div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">{assessment.title}</h1>
      <ol className="mt-6 flex gap-2">
        {steps.map((s, i) => (
          <li key={s} className={`flex-1 rounded-full py-1.5 text-center text-xs font-semibold ${i === step ? "bg-ink-900 text-white" : i < step ? "bg-brand-100 text-brand-700" : "bg-ink-100 text-ink-500"}`}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <div className="card mt-6 p-6 md:p-8">
        {current === "Rules" && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              {[["Questions", assessment.questionCount], ["Minutes", assessment.durationMinutes], ["Negative marking", assessment.negativeMarking || "None"]].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-ink-50 p-4"><div className="font-display text-2xl font-semibold">{v}</div><div className="text-[11px] uppercase tracking-wider text-ink-500">{l}</div></div>
              ))}
            </div>
            {assessment.instructions && <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700">{assessment.instructions}</p>}
            <ul className="space-y-2 text-sm text-ink-700">
              <li>• Set aside {assessment.durationMinutes} min somewhere quiet, with a steady connection.</li>
              <li>• The timer starts when you press <b>Start test</b>. It keeps running even if you close the window.</li>
              <li>• Unanswered questions score zero.</li>
              <li>• Everyone gets different questions, in a different order, so the test is fair.</li>
              {proctoring.webcam && <li>• Your camera stays on. Keep your face centred and well lit, with only you in view.</li>}
              {proctoring.microphone && <li>• Your microphone listens for talking or noise.</li>}
              {proctoring.fullscreen && <li>• The test runs in full screen. Leaving it, or switching tabs or windows, is noted.</li>}
              {proctoring.blockCopyPaste && <li>• Copy, paste, right-click and developer tools are off. Trying them is noted.</li>}
              {proctoring.maxViolations > 0 && <li>• If {proctoring.maxViolations} of these are noted, the test ends on its own.</li>}
              <li>• A person on the hiring team reviews camera snapshots, and anything noted, before any decision.</li>
            </ul>
            <label className="flex items-start gap-3 rounded-xl border border-ink-100 p-4">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span className="text-sm">I’ve read these rules. I agree to camera and microphone monitoring for this test, and I’ll take it on my own, without help.</span>
            </label>
            <div className="flex justify-end"><button className="btn-primary" disabled={!agree || !assessment.open && !resuming} onClick={() => setStep(1)}>{assessment.open || resuming ? "Check my setup" : "Not open yet"}</button></div>
          </div>
        )}

        {current === "Setup" && (
          <div className="grid gap-8 md:grid-cols-[1fr_280px]">
            <ul className="space-y-2">
              {Object.entries(checks).map(([k, c]) => (
                <li key={k} className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-3">
                  <span className="text-sm font-medium">{c.label}{c.detail && <span className="ml-2 text-xs font-normal text-ink-400">{c.detail}</span>}</span>
                  <span className={`text-xs font-bold ${c.state === "ok" ? "text-emerald-600" : c.state === "warn" ? "text-amber-600" : c.state === "fail" ? "text-rose-600" : "text-ink-400"}`}>{c.state === "ok" ? "✓ Ready" : c.state === "warn" ? "! Check this" : c.state === "fail" ? "✕ Fix this" : "…"}</span>
                </li>
              ))}
              {proctoring.webcam && status?.camera === "ok" && (
                <li className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-3">
                  <span className="text-sm font-medium">Face detection <span className="ml-2 text-xs font-normal text-ink-400">{status.detector === "mediapipe" ? "runs on your device" : status.detector}</span></span>
                  <span className={`text-xs font-bold ${faceOk ? "text-emerald-600" : "text-amber-600"}`}>{status.detector === "luminance" ? FACE_DETECTION_MISSING_PRECHECK : status.faces === null ? "Starting…" : status.faces === 1 ? "✓ Ready" : status.faces === 0 ? "Move into view" : `${status.faces} faces. Only you should be in view`}</span>
                </li>
              )}
              {!checksDone && <li className="text-sm text-ink-400">Checking your setup…</li>}
            </ul>
            <div>
              <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl bg-ink-900 ${proctoring.webcam ? "" : "hidden"}`}>
                <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                {status?.faces === 1 && <div className="absolute inset-[18%] rounded-[40%] border-2 border-mint-400/70" />}
              </div>
              {proctoring.microphone && (
                <div className="mt-3">
                  <div className="mb-1 text-xs text-ink-500">Say a few words to test your mic</div>
                  <div className="h-2 rounded-full bg-ink-100"><div className="h-full rounded-full bg-mint-500 transition-all" style={{ width: `${Math.round((status?.audioLevel ?? 0) * 100)}%` }} /></div>
                </div>
              )}
            </div>
            <div className="flex justify-between md:col-span-2">
              <button className="btn-ghost" onClick={runChecks}>Check again</button>
              <button className="btn-primary" disabled={!checksDone || blocking || !faceOk} onClick={() => setStep(2)}>Continue</button>
            </div>
          </div>
        )}

        {current === "Photo" && (
          <div className="grid gap-8 md:grid-cols-2">
            <div>
              <p className="text-sm text-ink-600">Fit your face in the circle, look at the camera, and take a photo. It’s saved with your test so the hiring team can confirm it’s you.</p>
              <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-ink-900">
                {photo ? (
                  // Mirrored like the preview, so it looks the way the candidate saw it; the stored image is not mirrored.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="Your photo" className="h-full w-full -scale-x-100 object-cover" />
                ) : (
                  <>
                    {/* The proctor reads this live element; the Setup step's video is gone (specs/bugs/face-photo-stale). */}
                    <video ref={(el) => { if (el) proctor.current?.attach(el); }} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                    <div aria-hidden="true" className={`pointer-events-none absolute left-1/2 top-1/2 aspect-square h-[60%] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 transition-colors ${inCircle ? "border-mint-400" : "border-dashed border-white/80"}`} />
                  </>
                )}
              </div>
              {!photo && (
                <p aria-live="polite" className={`mt-2 text-sm ${inCircle ? "text-emerald-600" : "text-ink-600"}`}>
                  {(status?.faces ?? 0) > 1 ? "Only you should be in view." : inCircle ? "Good. Hold still and take the photo." : status?.faces === 1 ? "Move so your face fills the circle." : "Fit your face in the circle."}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button className="btn-dark" disabled={!photo && !inCircle} onClick={() => setPhoto(photo ? null : proctor.current?.snapshot(0.85, 480) ?? null)}>{photo ? "Retake photo" : "Take photo"}</button>
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl bg-ink-50 p-4">
                <div className="text-xs uppercase tracking-wider text-ink-500">Your name on file</div>
                <div className="mt-1 font-display text-2xl font-semibold">{candidateName}</div>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-ink-100 p-4">
                <input type="checkbox" checked={nameOk} onChange={(e) => setNameOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span className="text-sm">I’m {candidateName}, and this photo is of me.</span>
              </label>
              <div className="flex justify-end"><button className="btn-primary" disabled={!photo || !nameOk} onClick={() => setStep(3)}>Continue</button></div>
            </div>
          </div>
        )}

        {current === "Start" && (
          <div className="py-6 text-center">
            <h2 className="font-display text-2xl font-semibold">{resuming ? "Ready to continue" : "You're all set"}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-500">{resuming ? "Your answers are saved. The timer kept running while you were away." : `Your ${assessment.durationMinutes} minutes start when you press Start test.`}{proctoring.fullscreen && " The test opens in full screen."}{!resuming && " Good luck."}</p>
            {error && <p className="mx-auto mt-4 max-w-md rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button className="btn-primary mt-8 px-10 py-3.5 text-base" disabled={busy} onClick={begin}>{busy ? "Getting your test ready…" : resuming ? "Continue test" : "Start test"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
