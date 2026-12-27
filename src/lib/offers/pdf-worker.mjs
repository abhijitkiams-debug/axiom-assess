// Checks and signs PDFs off the main thread, as src/lib/resume-worker.mjs does for resumes (ADR-004). Spawned by pdf-run.ts.
import { parentPort, workerData } from "node:worker_threads";

process.removeAllListeners("warning");
// The PDF library unpacks into one buffer that doubles as it fills. Files are 5 MB at most, so one this large is hostile.
// It ends the worker rather than throwing: the library would skip the part it couldn't read, and what it hides, and go on.
globalThis.Uint8Array = new Proxy(Uint8Array, {
  construct(type, args, target) {
    if (typeof args[0] === "number" && args[0] > 64_000_000) process.exit(1);
    return Reflect.construct(type, args, target);
  },
});
const { checkPdf, PdfError, signPdf } = await import("./pdf.ts");

try {
  const out = workerData.do === "check" ? await checkPdf(workerData.bytes) : await signPdf(workerData.bytes, workerData.sign);
  parentPort.postMessage({ ok: true, out });
} catch (e) {
  parentPort.postMessage({ ok: false, message: e instanceof PdfError ? e.message : null });
}
