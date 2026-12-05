"use client";
/**
 * Browser-side proctoring engine.
 *
 * Signals:
 *  - Face presence / multiple faces / looking away  — MediaPipe BlazeFace (self-hosted WASM),
 *    falling back to the native Shape Detection API, then to a luminance-only check.
 *  - Camera covered or too dark                      — frame luminance + variance.
 *  - Sustained speech / noise                        — Web Audio RMS with a sensitivity threshold.
 *  - Camera / microphone stream ending               — MediaStreamTrack "ended".
 * Browser-level signals (tab, focus, full-screen, clipboard, keys) are wired by the test room.
 */
import type { ProctoringConfig } from "./engine/config";
import { initialNoise, stepNoise } from "./proctor-noise";
import { faceCutOff, faceInCircle, type FaceBox } from "./face-circle";

export type ProctorEventType =
  | "NO_FACE" | "MULTIPLE_FACES" | "CAMERA_BLOCKED" | "CAMERA_LOST" | "MIC_LOST" | "NOISE" | "NOISE_SUSTAINED" | "LOOK_AWAY";

export interface ProctorStatus {
  camera: "off" | "starting" | "ok" | "error";
  mic: "off" | "ok" | "error";
  faces: number | null;
  inCircle: boolean; // one face inside the Photo step's guide circle
  detector: "mediapipe" | "native" | "luminance" | "none";
  audioLevel: number; // 0..1
}

type Detector = { count: (v: HTMLVideoElement) => Promise<{ n: number; offCentre: boolean; box?: FaceBox }> };

async function loadDetector(): Promise<{ d: Detector | null; kind: ProctorStatus["detector"] }> {
  try {
    const { FilesetResolver, FaceDetector } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks("/mediapipe");
    const fd = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: "/models/blaze_face_short_range.tflite", delegate: "CPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: 0.55,
    });
    return {
      kind: "mediapipe",
      d: {
        async count(v) {
          const res = fd.detectForVideo(v, performance.now());
          const dets = res.detections;
          let offCentre = false;
          let box: FaceBox | undefined;
          if (dets.length === 1 && dets[0].boundingBox && v.videoWidth) {
            const b = dets[0].boundingBox;
            box = { x: b.originX, y: b.originY, w: b.width, h: b.height };
            const cx = (b.originX + b.width / 2) / v.videoWidth;
            const cy = (b.originY + b.height / 2) / v.videoHeight;
            offCentre = Math.abs(cx - 0.5) > 0.3 || Math.abs(cy - 0.5) > 0.32;
          }
          return { n: dets.length, offCentre, box };
        },
      },
    };
  } catch (e) {
    console.warn("[proctor] MediaPipe unavailable, trying native FaceDetector", e);
  }
  const Native = (globalThis as unknown as { FaceDetector?: new (o: object) => { detect: (s: CanvasImageSource) => Promise<{ boundingBox?: DOMRectReadOnly }[]> } }).FaceDetector;
  if (Native) {
    try {
      const nd = new Native({ fastMode: true, maxDetectedFaces: 4 });
      return {
        kind: "native",
        d: {
          async count(v) {
            const faces = await nd.detect(v);
            const r = faces.length === 1 ? faces[0].boundingBox : undefined;
            return { n: faces.length, offCentre: false, box: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : undefined };
          },
        },
      };
    } catch {
      /* fall through */
    }
  }
  return { d: null, kind: "luminance" };
}

const NOISE_THRESHOLDS = [0, 0.14, 0.1, 0.07, 0.05, 0.035];

export class Proctor {
  stream: MediaStream | null = null;
  status: ProctorStatus = { camera: "off", mic: "off", faces: null, inCircle: false, detector: "none", audioLevel: 0 };
  private timers: number[] = [];
  private detector: Detector | null = null;
  private canvas = document.createElement("canvas");
  private streaks = { noFace: 0, multi: 0, dark: 0, away: 0 };
  private noise = initialNoise();
  private audioCtx: AudioContext | null = null;
  private stopped = false;

  constructor(
    private cfg: ProctoringConfig,
    private video: HTMLVideoElement,
    private onFlag: (t: ProctorEventType, msg: string) => void,
    private onStatus: (s: ProctorStatus) => void,
  ) {}

  private set(p: Partial<ProctorStatus>) {
    this.status = { ...this.status, ...p };
    this.onStatus(this.status);
  }

  async start() {
    if (!this.cfg.webcam && !this.cfg.microphone) return;
    this.set({ camera: this.cfg.webcam ? "starting" : "off" });
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: this.cfg.webcam ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } : false,
        audio: this.cfg.microphone ? { echoCancellation: true, noiseSuppression: false } : false,
      });
    } catch (e) {
      this.set({ camera: this.cfg.webcam ? "error" : "off", mic: this.cfg.microphone ? "error" : "off" });
      throw e;
    }
    if (this.cfg.webcam) {
      this.video.srcObject = this.stream;
      this.video.muted = true;
      await this.video.play().catch(() => {});
      const vt = this.stream.getVideoTracks()[0];
      vt?.addEventListener("ended", () => !this.stopped && this.onFlag("CAMERA_LOST", "Camera stream ended"));
      this.set({ camera: "ok" });
      const { d, kind } = await loadDetector();
      this.detector = d;
      this.set({ detector: kind });
      this.timers.push(window.setInterval(() => this.checkVideo(), 1500));
    }
    if (this.cfg.microphone) {
      const at = this.stream.getAudioTracks()[0];
      at?.addEventListener("ended", () => !this.stopped && this.onFlag("MIC_LOST", "Microphone stream ended"));
      this.audioCtx = new AudioContext();
      const src = this.audioCtx.createMediaStreamSource(this.stream);
      const an = this.audioCtx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const threshold = NOISE_THRESHOLDS[this.cfg.noiseSensitivity] ?? 0.07;
      this.set({ mic: "ok" });
      this.timers.push(
        window.setInterval(() => {
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const x of buf) sum += x * x;
          const rms = Math.sqrt(sum / buf.length);
          this.set({ audioLevel: Math.min(1, rms / (threshold * 2)) });
          const { s, flag } = stepNoise(this.noise, rms > threshold);
          this.noise = s;
          if (flag === "NOISE") this.onFlag("NOISE", `Sustained audio (RMS ${rms.toFixed(3)})`);
          else if (flag === "NOISE_SUSTAINED") this.onFlag("NOISE_SUSTAINED", `Sustained audio for 10+ s (RMS ${rms.toFixed(3)})`);
        }, 250),
      );
    }
  }

  private luminance(): { mean: number; variance: number } {
    const w = 64, h = 48;
    this.canvas.width = w;
    this.canvas.height = h;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(this.video, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let s = 0, s2 = 0;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      s += l;
      s2 += l * l;
    }
    const n = d.length / 4;
    const mean = s / n;
    return { mean, variance: s2 / n - mean * mean };
  }

  private async checkVideo() {
    if (this.stopped || this.video.readyState < 2) return;
    const { mean, variance } = this.luminance();
    const dark = mean < 22 || variance < 40;
    this.streaks.dark = dark ? this.streaks.dark + 1 : 0;
    if (this.streaks.dark === 3) this.onFlag("CAMERA_BLOCKED", `Frame too dark or uniform (lum ${mean.toFixed(0)})`);
    if (dark || !this.detector) {
      this.set({ faces: this.detector ? 0 : null, inCircle: false });
      return;
    }
    try {
      const v = this.video;
      const { n, offCentre: farOff, box } = await this.detector.count(v);
      const offCentre = farOff || (n === 1 && !!box && faceCutOff(box, v.videoWidth, v.videoHeight));
      this.set({ faces: n, inCircle: n === 1 && !!box && faceInCircle(box, v.videoWidth, v.videoHeight) });
      this.streaks.noFace = n === 0 ? this.streaks.noFace + 1 : 0;
      this.streaks.multi = n > 1 ? this.streaks.multi + 1 : 0;
      this.streaks.away = offCentre ? this.streaks.away + 1 : 0;
      if (this.streaks.noFace === 4) this.onFlag("NO_FACE", "No face detected for ~6 seconds");
      if (this.streaks.multi === 2) this.onFlag("MULTIPLE_FACES", `${n} faces detected`);
      if (this.streaks.away === 2) this.onFlag("LOOK_AWAY", "Face partly out of view for ~3 seconds");
      if (this.streaks.noFace > 20) this.streaks.noFace = 3; // re-flag roughly every 25 s while absent
      if (this.streaks.multi > 10) this.streaks.multi = 1;
    } catch {
      /* transient detector error */
    }
  }

  /** Read frames from another <video> (the Photo step's live preview); a removed element is paused by the browser. */
  attach(v: HTMLVideoElement) {
    if (v === this.video) return;
    this.video = v;
    if (this.stream) {
      v.srcObject = this.stream;
      v.muted = true;
      v.play().catch(() => {});
    }
  }

  snapshot(quality = 0.6, width = 240): string | null {
    const v = this.video;
    if (!this.cfg.webcam || v.readyState < 2 || !v.videoWidth) return null;
    const w = width, h = Math.round((width * 3) / 4);
    this.canvas.width = w;
    this.canvas.height = h;
    const ctx = this.canvas.getContext("2d")!;
    // Centre 4:3 of the frame, as the preview shows it, instead of stretching a widescreen frame.
    const sw = Math.min(v.videoWidth, (v.videoHeight * 4) / 3), sh = (sw * 3) / 4;
    ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
    return this.canvas.toDataURL("image/jpeg", quality);
  }

  stop() {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.audioCtx?.close().catch(() => {});
  }
}
