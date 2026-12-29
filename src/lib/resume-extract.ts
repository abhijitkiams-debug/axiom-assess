/** Runs extractText in a worker thread with a memory cap and a hard timeout (ADR-004). Server-side only. */
import path from "node:path";
import { Worker } from "node:worker_threads";
import { ResumeTextError, type ResumeKind } from "./resume";

const WORKER_TIMEOUT_MS = 20_000;
// Docker copies the whole build dir to /app and starts there; node:test runs from the repo root. Both have src/ at cwd.
const WORKER_PATH = path.join(process.cwd(), "src/lib/resume-worker.mjs");
const UNREADABLE = "This file could not be read.";

/** Like extractText, but a hostile file can only stall or crash the worker. Transfers (detaches) `bytes` when it owns its whole buffer. */
export function extractTextIsolated(bytes: Uint8Array, kind: ResumeKind, timeoutMs = WORKER_TIMEOUT_MS, most?: number): Promise<string> {
  const own = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err: string | null, text?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void worker.terminate();
      if (err === null) resolve(text ?? "");
      else reject(new ResumeTextError(err));
    };
    let worker: Worker;
    try {
      worker = new Worker(WORKER_PATH, {
        workerData: { bytes: own, kind, most },
        transferList: [own.buffer as ArrayBuffer],
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      });
    } catch {
      return reject(new ResumeTextError(UNREADABLE));
    }
    // Logs carry the failure class only (code, name, exit code), never the error message or text: either may hold file content.
    const timer = setTimeout(() => {
      if (!done) console.error(`[resume] extract worker timed out after ${timeoutMs} ms`);
      finish("This file took too long to read.");
    }, timeoutMs);
    worker.on("message", (m: { ok: boolean; text?: string; message?: string | null }) => finish(m.ok ? null : m.message || UNREADABLE, m.text));
    worker.on("error", (e: Error & { code?: string }) => {
      if (!done) console.error("[resume] extract worker failed:", e.code ?? e.name); // e.g. ERR_WORKER_OUT_OF_MEMORY
      finish(UNREADABLE);
    });
    worker.on("exit", (code) => {
      if (!done) console.error("[resume] extract worker exited early:", code);
      finish(UNREADABLE); // no-op after a message
    });
  });
}
