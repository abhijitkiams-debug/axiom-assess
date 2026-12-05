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
  WINDOW_SPLIT: { severity: "MEDIUM", penalty: 5, label: "Made the test window smaller (split screen)" },
  NO_FACE: { severity: "MEDIUM", penalty: 5, label: "No face visible on camera" },
  MULTIPLE_FACES: { severity: "HIGH", penalty: 10, label: "More than one face detected" },
  CAMERA_BLOCKED: { severity: "HIGH", penalty: 10, label: "Camera covered or image too dark" },
  CAMERA_LOST: { severity: "HIGH", penalty: 10, label: "Camera stream stopped" },
  MIC_LOST: { severity: "MEDIUM", penalty: 5, label: "Microphone stream stopped" },
  NOISE: { severity: "LOW", penalty: 2, label: "Sustained speech or noise detected" },
  NOISE_SUSTAINED: { severity: "MEDIUM", penalty: 5, label: "Sustained speech or noise for 10+ seconds" },
  FACE_DETECTION_UNAVAILABLE: { severity: "HIGH", penalty: 10, label: "Face detection unavailable during the test" },
  COPY_PASTE: { severity: "MEDIUM", penalty: 4, label: "Copy, cut or paste attempted" },
  CONTEXT_MENU: { severity: "LOW", penalty: 1, label: "Right-click attempted" },
  DEVTOOLS_KEY: { severity: "MEDIUM", penalty: 5, label: "Developer-tools / print shortcut pressed" },
  MULTI_DISPLAY: { severity: "MEDIUM", penalty: 5, label: "Multiple displays detected" },
  OFFLINE: { severity: "LOW", penalty: 1, label: "Network connection lost" },
  LOOK_AWAY: { severity: "MEDIUM", penalty: 4, label: "Face partly out of camera view" },
  SNAPSHOT: { severity: "INFO", penalty: 0, label: "Periodic webcam snapshot" },
  IDENTITY: { severity: "INFO", penalty: 0, label: "Identity photo captured" },
  RESUMED: { severity: "INFO", penalty: 0, label: "Session resumed" },
};

/** Candidate may leave the test tab (or split the screen) this many times; the last one terminates the attempt. */
export const TAB_SWITCH_LIMIT = 3;
/** Events that share the tab-switch counter. */
export const STRIKE_TYPES: ReadonlySet<string> = new Set(["TAB_HIDDEN", "WINDOW_SPLIT"]);

export function tabSwitchOutcome(count: number): { terminate: boolean; warning: 1 | 2 | null } {
  if (count >= TAB_SWITCH_LIMIT) return { terminate: true, warning: null };
  return { terminate: false, warning: count === 1 ? 1 : count === 2 ? 2 : null };
}

/** FR-004: these events count once per attempt, even when the candidate reloads the test page. */
export const ONCE_PER_ATTEMPT: ReadonlySet<string> = new Set(["FACE_DETECTION_UNAVAILABLE"]);

export function shouldRecordEvent(type: string, priorCount: number): boolean {
  return !ONCE_PER_ATTEMPT.has(type) || priorCount === 0;
}

export function clampMix(mix: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(mix)) if (Number.isFinite(v) && v > 0) out[k] = v;
  return out;
}
