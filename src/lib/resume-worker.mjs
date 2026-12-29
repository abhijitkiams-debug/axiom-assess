// Resume text extraction off the main thread (ADR-004): pdf.js runs synchronously, so a hostile PDF in-process
// would block the event loop. Spawned by resume-extract.ts; loaded by path at runtime, never bundled by Next.
// It imports resume.ts itself (one copy of the parsers and their guards): under node:test the inherited
// `--import tsx` loads it; under `next start` Node's built-in TypeScript type stripping does (Node >= 22.18).
import { parentPort, workerData } from "node:worker_threads";

// This worker's own process: drops the per-spawn type-stripping notices (MODULE_TYPELESS_PACKAGE_JSON, ExperimentalWarning).
process.removeAllListeners("warning");
const { extractText, ResumeTextError } = await import("./resume.ts");

try {
  parentPort.postMessage({ ok: true, text: await extractText(workerData.bytes, workerData.kind, workerData.most) });
} catch (e) {
  parentPort.postMessage({ ok: false, message: e instanceof ResumeTextError ? e.message : null });
}
