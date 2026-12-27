/** Runs pdf.ts in a worker with a memory cap and a hard timeout, so a hostile file can only stall or crash the worker. Server-side only. */
import path from "node:path";
import { Worker } from "node:worker_threads";
import { PdfError, type Sign } from "./pdf";

const WORKER = path.join(process.cwd(), "src/lib/offers/pdf-worker.mjs"); // found the same way as resume-extract.ts finds its own
const UNREADABLE = "This PDF could not be read. Save it again, then try once more.";

export type PdfJob = { do: "check"; bytes: Uint8Array } | { do: "sign"; bytes: Uint8Array; sign: Sign };

let last: Promise<unknown> = Promise.resolve();
/** One at a time, so what the process grows by is this file's doing. */
export function inPdfWorker(job: PdfJob, timeoutMs = 20_000): Promise<Uint8Array | undefined> {
  const mine = last.then(() => run(job, timeoutMs));
  last = mine.catch(() => {});
  return mine;
}

function run(job: PdfJob, timeoutMs: number):Promise<Uint8Array | undefined> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, { workerData: job, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    // resourceLimits leaves out what a file unpacks into. The worker refuses one huge buffer; many smaller ones are watched from here.
    const start = process.memoryUsage.rss();
    const watch = setInterval(() => { if (process.memoryUsage.rss() - start > 600_000_000) stop(UNREADABLE, "stopped: too much memory"); }, 20);
    // The first of these settles it; the rest do nothing. Logs carry the kind of failure only, never what a file says.
    const stop = (why: string, log?: string) => { clearInterval(watch); clearTimeout(timer); if (log) console.error(`[offer] PDF worker ${log}`); reject(new PdfError(why)); void worker.terminate(); };
    const timer = setTimeout(() => stop("This PDF took too long to read.", `timed out after ${timeoutMs} ms`), timeoutMs);
    worker.once("message", (m: { ok: boolean; out?: Uint8Array; message?: string | null }) => {
      if (!m.ok) return stop(m.message || UNREADABLE);
      clearInterval(watch);
      clearTimeout(timer);
      resolve(m.out);
      void worker.terminate();
    });
    worker.once("error", (e: Error & { code?: string }) => stop(UNREADABLE, `failed: ${e.code ?? e.name}`));
    worker.once("exit", () => stop(UNREADABLE)); // also how it refuses a huge buffer
  });
}
