import { CATEGORIES, type Category } from "../bank/types";

export interface ProctoringConfig {
  webcam: boolean;
  microphone: boolean;
  fullscreen: boolean;
  identityCheck: boolean;
  blockCopyPaste: boolean;
  snapshotIntervalSec: number; // 0 = off
  maxViolations: number; // 0 = never auto-terminate
  noiseSensitivity: number; // 1 (lenient) .. 5 (strict)
}

export const DEFAULT_PROCTORING: ProctoringConfig = {
  webcam: true,
  microphone: true,
  fullscreen: true,
  identityCheck: true,
  blockCopyPaste: true,
  snapshotIntervalSec: 45,
  maxViolations: 12,
  noiseSensitivity: 3,
};

export type Mix = Partial<Record<Category, number>>;
export const BALANCED_MIX: Mix = Object.fromEntries(CATEGORIES.map((c) => [c, 1]));
export const DEFAULT_DIFFICULTY_MIX: Record<string, number> = { "1": 10, "2": 20, "3": 35, "4": 22, "5": 13 };

export function parseProctoring(v: unknown): ProctoringConfig {
  return { ...DEFAULT_PROCTORING, ...((v as Partial<ProctoringConfig>) ?? {}) };
}

/** Proctoring event catalogue: severity and integrity penalty. */
export const EVENT_RULES: Record<string, { severity: "INFO" | "LOW" | "MEDIUM" | "HIGH"; penalty: number; label: string }> = {
  TAB_HIDDEN: { severity: "MEDIUM", penalty: 5, label: "Switched tab or minimised window" },
  WINDOW_BLUR: { severity: "LOW", penalty: 2, label: "Test window lost focus" },
  FULLSCREEN_EXIT: { severity: "MEDIUM", penalty: 5, label: "Exited full-screen mode" },
  NO_FACE: { severity: "MEDIUM", penalty: 5, label: "No face visible on camera" },
  MULTIPLE_FACES: { severity: "HIGH", penalty: 10, label: "More than one face detected" },
  CAMERA_BLOCKED: { severity: "HIGH", penalty: 10, label: "Camera covered or image too dark" },
  CAMERA_LOST: { severity: "HIGH", penalty: 10, label: "Camera stream stopped" },
  MIC_LOST: { severity: "MEDIUM", penalty: 5, label: "Microphone stream stopped" },
  NOISE: { severity: "LOW", penalty: 2, label: "Sustained speech or noise detected" },
  COPY_PASTE: { severity: "MEDIUM", penalty: 4, label: "Copy, cut or paste attempted" },
  CONTEXT_MENU: { severity: "LOW", penalty: 1, label: "Right-click attempted" },
  DEVTOOLS_KEY: { severity: "MEDIUM", penalty: 5, label: "Developer-tools / print shortcut pressed" },
  MULTI_DISPLAY: { severity: "MEDIUM", penalty: 5, label: "Multiple displays detected" },
  OFFLINE: { severity: "LOW", penalty: 1, label: "Network connection lost" },
  LOOK_AWAY: { severity: "LOW", penalty: 2, label: "Face moved out of frame centre" },
  SNAPSHOT: { severity: "INFO", penalty: 0, label: "Periodic webcam snapshot" },
  IDENTITY: { severity: "INFO", penalty: 0, label: "Identity photo captured" },
  RESUMED: { severity: "INFO", penalty: 0, label: "Session resumed" },
};

export function clampMix(mix: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(mix)) if (Number.isFinite(v) && v > 0) out[k] = v;
  return out;
}
