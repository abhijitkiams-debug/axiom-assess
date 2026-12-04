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

const STEPS = ["Instructions", "System check", "Identity", "Start"];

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
    setCheck("browser", { label: "Supported browser", state: navigator.mediaDevices && document.fullscreenEnabled !== undefined ? "ok" : "fail", detail: navigator.userAgent.match(/(Chrome|Firefox|Edg|Safari)\/[\d.]+/)?.[0] });
    setCheck("secure", { label: "Secure connection", state: window.isSecureContext ? "ok" : "fail", detail: window.isSecureContext ? "HTTPS / localhost" : "Camera requires HTTPS" });
    if (proctoring.fullscreen) setCheck("fullscreen", { label: "Full-screen support", state: document.fullscreenEnabled ? "ok" : "fail" });
    const scr = window.screen as Screen & { isExtended?: boolean };
    setCheck("display", { label: "Single display", state: scr.isExtended ? "warn" : "ok", detail: scr.isExtended ? "Disconnect extra monitors before starting" : `${window.screen.width}×${window.screen.height}` });
    // network latency
    const t0 = performance.now();
    try {
      await fetch("/api/ping", { cache: "no-store" });
      const ms = Math.round(performance.now() - t0);
      setCheck("network", { label: "Network", state: ms < 800 ? "ok" : "warn", detail: `${ms} ms round-trip` });
    } catch {
      setCheck("network", { label: "Network", state: "fail", detail: "Cannot reach server" });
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
        if (proctoring.webcam) setCheck("camera", { label: "Camera", state: "fail", detail: msg === "NotAllowedError" ? "Permission denied — allow camera access in the address bar" : msg });
        if (proctoring.microphone) setCheck("mic", { label: "Microphone", state: "fail", detail: msg === "NotAllowedError" ? "Permission denied" : msg });
      }
    }
  }

  useEffect(() => {
    if (step === 1) runChecks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const faceOk = !proctoring.webcam || status?.faces === 1;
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
      if (!res.ok) throw new Error(data.error ?? "Could not start");
      proctor.current?.stop();
      router.push(`/me/attempt/${data.attemptId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start");
      setBusy(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }

  const needIdentity = proctoring.identityCheck && !resuming;
  const steps = needIdentity ? STEPS : STEPS.filter((s) => s !== "Identity");
  const current = steps[step];

  if (existing && !resuming) {
    return (
      <div className="card p-10 text-center">
        <h1 className="font-display text-2xl font-semibold">You have already completed this assessment.</h1>
        <a href="/me" className="btn-primary mt-6">Back to dashboard</a>
      </div>
    );
  }

  return (
    <div>
      <div className="kicker mb-2">{resuming ? "Resume assessment" : "Before you begin"}</div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">{assessment.title}</h1>
      <ol className="mt-6 flex gap-2">
        {steps.map((s, i) => (
          <li key={s} className={`flex-1 rounded-full py-1.5 text-center text-xs font-semibold ${i === step ? "bg-ink-900 text-white" : i < step ? "bg-brand-100 text-brand-700" : "bg-ink-100 text-ink-500"}`}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <div className="card mt-6 p-6 md:p-8">
        {current === "Instructions" && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              {[["Questions", assessment.questionCount], ["Minutes", assessment.durationMinutes], ["Negative marking", assessment.negativeMarking || "None"]].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-ink-50 p-4"><div className="font-display text-2xl font-semibold">{v}</div><div className="text-[11px] uppercase tracking-wider text-ink-500">{l}</div></div>
              ))}
            </div>
            {assessment.instructions && <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink-700">{assessment.instructions}</p>}
            <ul className="space-y-2 text-sm text-ink-700">
              <li>• The timer starts when you press <b>Start</b> and continues even if you close the window. Unanswered questions score zero.</li>
              <li>• Every candidate receives a different set of questions in a different order.</li>
              {proctoring.webcam && <li>• Your webcam stays on. Keep your face clearly visible, centred, and well lit. Only you should be in view.</li>}
              {proctoring.microphone && <li>• Your microphone is monitored for sustained speech or noise. Sit somewhere quiet.</li>}
              {proctoring.fullscreen && <li>• The test runs in full-screen. Leaving full-screen, switching tabs or windows is recorded.</li>}
              {proctoring.blockCopyPaste && <li>• Copy, paste, right-click and developer tools are disabled and attempts are recorded.</li>}
              {proctoring.maxViolations > 0 && <li>• After {proctoring.maxViolations} recorded violations your test ends automatically.</li>}
              <li>• Webcam snapshots and flags are reviewed by your institution. Automated flags are always checked by a person.</li>
            </ul>
            <label className="flex items-start gap-3 rounded-xl border border-ink-100 p-4">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span className="text-sm">I have read the instructions, I consent to camera/microphone monitoring for this assessment, and I will complete it on my own without assistance.</span>
            </label>
            <div className="flex justify-end"><button className="btn-primary" disabled={!agree || !assessment.open && !resuming} onClick={() => setStep(1)}>{assessment.open || resuming ? "Continue to system check" : "Assessment not open"}</button></div>
          </div>
        )}

        {current === "System check" && (
          <div className="grid gap-8 md:grid-cols-[1fr_280px]">
            <ul className="space-y-2">
              {Object.entries(checks).map(([k, c]) => (
                <li key={k} className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-3">
                  <span className="text-sm font-medium">{c.label}{c.detail && <span className="ml-2 text-xs font-normal text-ink-400">{c.detail}</span>}</span>
                  <span className={`text-xs font-bold ${c.state === "ok" ? "text-emerald-600" : c.state === "warn" ? "text-amber-600" : c.state === "fail" ? "text-rose-600" : "text-ink-400"}`}>{c.state === "ok" ? "✓ Ready" : c.state === "warn" ? "! Check" : c.state === "fail" ? "✕ Failed" : "…"}</span>
                </li>
              ))}
              {proctoring.webcam && status?.camera === "ok" && (
                <li className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-3">
                  <span className="text-sm font-medium">Face detection <span className="ml-2 text-xs font-normal text-ink-400">{status.detector === "mediapipe" ? "on-device AI" : status.detector}</span></span>
                  <span className={`text-xs font-bold ${faceOk ? "text-emerald-600" : "text-amber-600"}`}>{status.detector === "luminance" ? FACE_DETECTION_MISSING_PRECHECK : status.faces === null ? "starting…" : status.faces === 1 ? "✓ 1 face" : status.faces === 0 ? "No face — move into view" : `${status.faces} faces — only you should be visible`}</span>
                </li>
              )}
              {!checksDone && <li className="text-sm text-ink-400">Running checks…</li>}
            </ul>
            <div>
              <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl bg-ink-900 ${proctoring.webcam ? "" : "hidden"}`}>
                <video ref={video} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                {status?.faces === 1 && <div className="absolute inset-[18%] rounded-[40%] border-2 border-mint-400/70" />}
              </div>
              {proctoring.microphone && (
                <div className="mt-3">
                  <div className="mb-1 text-xs text-ink-500">Microphone level — say a few words</div>
                  <div className="h-2 rounded-full bg-ink-100"><div className="h-full rounded-full bg-mint-500 transition-all" style={{ width: `${Math.round((status?.audioLevel ?? 0) * 100)}%` }} /></div>
                </div>
              )}
            </div>
            <div className="flex justify-between md:col-span-2">
              <button className="btn-ghost" onClick={runChecks}>Re-run checks</button>
              <button className="btn-primary" disabled={!checksDone || blocking || !faceOk} onClick={() => setStep(2)}>Continue</button>
            </div>
          </div>
        )}

        {current === "Identity" && (
          <div className="grid gap-8 md:grid-cols-2">
            <div>
              <p className="text-sm text-ink-600">Look straight at the camera with your face well lit, then capture your verification photo. It is stored with your attempt for your institution to review.</p>
              <div className="mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-ink-900">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="Your verification capture" className="h-full w-full object-cover" />
                ) : (
                  <video ref={(el) => { if (el && proctor.current?.stream) { el.srcObject = proctor.current.stream; el.play().catch(() => {}); } }} playsInline muted className="h-full w-full -scale-x-100 object-cover" />
                )}
              </div>
              <div className="mt-3 flex gap-2">
                <button className="btn-dark" disabled={!faceOk} onClick={() => setPhoto(proctor.current?.snapshot(0.8) ?? null)}>{photo ? "Retake photo" : "Capture photo"}</button>
                {photo && <button className="btn-ghost" onClick={() => setPhoto(null)}>Clear</button>}
              </div>
              {!faceOk && <p className="mt-2 text-xs text-amber-600">Exactly one face must be visible to capture.</p>}
            </div>
            <div className="space-y-4">
              <div className="rounded-xl bg-ink-50 p-4">
                <div className="text-xs uppercase tracking-wider text-ink-500">Registered name</div>
                <div className="mt-1 font-display text-2xl font-semibold">{candidateName}</div>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-ink-100 p-4">
                <input type="checkbox" checked={nameOk} onChange={(e) => setNameOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span className="text-sm">I confirm that I am {candidateName} and the photo is of me.</span>
              </label>
              <div className="flex justify-end"><button className="btn-primary" disabled={!photo || !nameOk} onClick={() => setStep(3)}>Continue</button></div>
            </div>
          </div>
        )}

        {current === "Start" && (
          <div className="py-6 text-center">
            <h2 className="font-display text-2xl font-semibold">{resuming ? "Ready to resume" : "All set"}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-500">{resuming ? "Your answers were saved. The timer has kept running while you were away." : `The ${assessment.durationMinutes}-minute timer starts as soon as you press Start.`}{proctoring.fullscreen && " The test will open in full-screen."}</p>
            {error && <p className="mx-auto mt-4 max-w-md rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button className="btn-primary mt-8 px-10 py-3.5 text-base" disabled={busy} onClick={begin}>{busy ? "Preparing your paper…" : resuming ? "Resume assessment" : "Start assessment"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
