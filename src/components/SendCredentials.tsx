"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import DownloadCredentials, { downloadCredentials } from "./DownloadCredentials";
import { useStaff } from "./ReadOnly";
import { deleteCandidates, matchingCandidateIds, resetForDownload, retryCredentials, sendCredentials, type ActionResult, type SendResult } from "@/app/console/actions";

type Out = { error?: string; res?: SendResult & { summary: string }; token?: string };
type Opts = { toStudents: boolean; toCollege: boolean };

function useSender() {
  const [out, setOut] = useState<Out>({});
  const [pending, start] = useTransition();
  // The token (not the passwords) is kept so "Retry failed" can resend; it lives only in this component's memory.
  const last = useRef<{ token?: string } & Opts>({ toStudents: true, toCollege: false });
  function run(fn: typeof sendCredentials, input: { token?: string; userIds?: string[] } & Opts) {
    start(async () => {
      try {
        const r: ActionResult = await fn(input);
        const res = r?.data as (SendResult & { summary: string }) | undefined;
        const token = res?.token ?? input.token; // also present on an error after a reset, so passwords can still be recovered
        last.current = { token, toStudents: input.toStudents, toCollege: input.toCollege };
        setOut(r?.error ? { error: r.error, token } : { res, token });
      } catch {
        setOut({ error: "The emails didn’t send. Try again." });
      }
    });
  }
  return { out, pending, run, last };
}

function Result({ out, pending, retry }: { out: Out; pending: boolean; retry: () => void }) {
  if (out.error) return <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{out.error}</p>;
  if (!out.res) return null;
  const { res } = out;
  return (
    <div role="status" className="space-y-2 text-xs">
      <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{res.summary}</p>
      {res.failed.length > 0 && (
        <>
          <ul className="max-h-40 overflow-y-auto rounded-lg bg-rose-50 p-3 text-rose-700">{res.failed.map((f) => <li key={f.recipient}>{f.recipient}: {f.error}</li>)}</ul>
          <button type="button" className="btn-outline btn-sm" disabled={pending} onClick={retry}>{pending ? "Retrying…" : "Retry failed"}</button>
        </>
      )}
    </div>
  );
}

function Options({ o, set }: { o: Opts; set: (o: Opts) => void }) {
  return (
    <div className="space-y-1 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={o.toStudents} onChange={(e) => set({ ...o, toStudents: e.target.checked })} /> Email each candidate who has an email</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={o.toCollege} onChange={(e) => set({ ...o, toCollege: e.target.checked })} /> Email the placement contact (.xlsx of candidates)</label>
    </div>
  );
}

/** After an import: sends the new credentials held in the sealed token. */
export function SendFromToken({ token }: { token: string }) {
  const { out, pending, run, last } = useSender();
  const [o, setO] = useState<Opts>({ toStudents: true, toCollege: false });
  return (
    <div className="space-y-2 border-t border-ink-100 pt-3">
      <div className="text-xs font-semibold text-ink-600">Email logins</div>
      <Options o={o} set={setO} />
      <button type="button" className="btn-primary btn-sm" disabled={pending || (!o.toStudents && !o.toCollege)} onClick={() => run(sendCredentials, { token, ...o })}>{pending ? "Sending…" : "Send emails"}</button>
      <Result out={out} pending={pending} retry={() => run(retryCredentials, { token: last.current.token ?? token, toStudents: last.current.toStudents, toCollege: last.current.toCollege })} />
    </div>
  );
}

/** Header checkbox: ticks or clears every row box on this page. */
export function SelectPage() {
  return (
    <input
      type="checkbox"
      aria-label="Select all on this page"
      onChange={(e) => document.querySelectorAll<HTMLInputElement>('input[name="sel"][form="send-sel"]').forEach((b) => { b.checked = e.target.checked; })}
    />
  );
}

type Filter = { q?: string; college?: string; dept?: string; batch?: string; role?: string };

/**
 * Candidates page: row checkboxes (name="sel", form="send-sel") feed this form, or "Select all N matching" takes the whole filter.
 * Both actions reset passwords, so they confirm first. Keyed on the filter by the page, so a new filter clears "all matching".
 */
export function SendSelected({ total, onPage, filter, canDelete = false }: { total: number; onPage: number; filter: Filter; canDelete?: boolean }) {
  const router = useRouter(), staff = useStaff(), downloads = !staff || staff.ticks.includes("DOWNLOADS");
  const [del, setDel] = useState<{ error?: string; summary?: string }>({});
  const { out, pending, run, last } = useSender();
  const [o, setO] = useState<Opts>({ toStudents: true, toCollege: false });
  const [all, setAll] = useState(false);
  const [dl, setDl] = useState<{ error?: string; summary?: string; token?: string }>({});
  const [busy, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  async function selected(): Promise<string[] | null> {
    if (all) {
      const r = await matchingCandidateIds(filter);
      if (r?.error) { window.alert(r.error); return null; }
      return (r?.data as { ids: string[] }).ids;
    }
    const ids = new FormData(form.current!).getAll("sel").map(String);
    if (!ids.length) { window.alert("Select at least one candidate."); return null; }
    return ids;
  }

  function download() {
    start(async () => {
      const userIds = await selected();
      if (!userIds) return;
      if (!window.confirm(`Reset ${userIds.length} password(s) and download them? Their current passwords stop working.`)) return;
      try {
        const r = await resetForDownload({ userIds });
        if (r?.error) return setDl({ error: r.error });
        const { token, summary } = r?.data as { token: string; summary: string };
        setDl({ token, summary, error: (await downloadCredentials(token)) || undefined });
      } catch {
        setDl({ error: "The download didn’t work. Try again." });
      }
    });
  }

  /** bulk-student-delete: typed confirmation, then the server deletes and skips anyone mid-test. */
  function remove() {
    start(async () => {
      const userIds = await selected();
      if (!userIds) return;
      const word = `DELETE ${userIds.length}`;
      const typed = window.prompt(`Permanently delete ${userIds.length} candidate(s) and all their results, certificates and proctoring data? This can’t be undone.\n\nType ${word} to confirm.`);
      if (typed === null) return;
      try {
        const r = await deleteCandidates({ userIds, confirm: typed });
        if (r?.error) return setDel({ error: r.error });
        const { deleted, skipped } = r?.data as { deleted: number; skipped: number };
        setDel({ summary: `Deleted ${deleted} candidate(s).${skipped ? ` Skipped ${skipped}: mid-test, with an offer, signing in as an employee, or referred by you.` : ""}` });
        setAll(false);
        document.querySelectorAll<HTMLInputElement>('input[name="sel"][form="send-sel"]').forEach((b) => { b.checked = false; });
        router.refresh();
      } catch {
        setDel({ error: "The delete didn’t finish. Reload to check, then try again." });
      }
    });
  }

  return (
    <form
      id="send-sel"
      ref={form}
      className="card space-y-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const userIds = await selected();
          if (!userIds) return;
          if (!window.confirm(`This resets the password of ${userIds.length} selected candidate(s) and emails the new one. Their old passwords stop working. Continue?`)) return;
          run(sendCredentials, { userIds, ...o });
        });
      }}
    >
      {total > onPage && (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Select all {total.toLocaleString()} matching students
        </label>
      )}
      <div className="text-xs font-semibold text-ink-600">Send logins to selected candidates (resets passwords)</div>
      <Options o={o} set={setO} />
      <div className="flex flex-wrap gap-2">
        <button className="btn-outline btn-sm" disabled={pending || busy || (!o.toStudents && !o.toCollege)}>{pending ? "Sending…" : "Reset passwords and send"}</button>
        {downloads && <button type="button" className="btn-outline btn-sm" disabled={pending || busy} onClick={download}>{busy ? "Working…" : "Reset passwords and download"}</button>}
      </div>
      {canDelete && (
        <div className="space-y-2 border-t border-ink-100 pt-3">
          <div className="text-xs font-semibold text-ink-600">Delete selected candidates (permanent, with their results)</div>
          <button type="button" className="btn-danger btn-sm" disabled={pending || busy} onClick={remove}>{busy ? "Working…" : "Delete selected"}</button>
        </div>
      )}
      {del.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{del.error}</p>}
      {del.summary && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{del.summary}</p>}
      <Result out={out} pending={pending} retry={() => run(retryCredentials, { token: last.current.token, toStudents: last.current.toStudents, toCollege: last.current.toCollege })} />
      {out.token && <DownloadCredentials token={out.token} />}
      {dl.error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{dl.error}</p>}
      {dl.summary && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{dl.summary}</p>}
      {dl.token && <DownloadCredentials token={dl.token} />}
    </form>
  );
}
