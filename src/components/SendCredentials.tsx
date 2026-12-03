"use client";
import { useRef, useState, useTransition } from "react";
import DownloadCredentials from "./DownloadCredentials";
import { retryCredentials, sendCredentials, type ActionResult, type SendResult } from "@/app/console/actions";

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
        setOut({ error: "Sending failed. Try again." });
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
      <label className="flex items-center gap-2"><input type="checkbox" checked={o.toStudents} onChange={(e) => set({ ...o, toStudents: e.target.checked })} /> Email each student that has an email</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={o.toCollege} onChange={(e) => set({ ...o, toCollege: e.target.checked })} /> Email the placement contact (.xlsx of students)</label>
    </div>
  );
}

/** After an import: sends the new credentials held in the sealed token. */
export function SendFromToken({ token }: { token: string }) {
  const { out, pending, run, last } = useSender();
  const [o, setO] = useState<Opts>({ toStudents: true, toCollege: false });
  return (
    <div className="space-y-2 border-t border-ink-100 pt-3">
      <div className="text-xs font-semibold text-ink-600">Email credentials</div>
      <Options o={o} set={setO} />
      <button type="button" className="btn-primary btn-sm" disabled={pending || (!o.toStudents && !o.toCollege)} onClick={() => run(sendCredentials, { token, ...o })}>{pending ? "Sending…" : "Send emails"}</button>
      <Result out={out} pending={pending} retry={() => run(retryCredentials, { token: last.current.token ?? token, toStudents: last.current.toStudents, toCollege: last.current.toCollege })} />
    </div>
  );
}

/** Candidates page: row checkboxes (name="sel", form="send-sel") feed this form. Resets passwords, so it confirms first. */
export function SendSelected() {
  const { out, pending, run, last } = useSender();
  const [o, setO] = useState<Opts>({ toStudents: true, toCollege: false });
  return (
    <form
      id="send-sel"
      className="card space-y-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const userIds = new FormData(e.currentTarget).getAll("sel").map(String);
        if (!userIds.length) return setOutError();
        if (!window.confirm(`This resets the password of ${userIds.length} selected student(s) and emails the new one. Their old passwords stop working. Continue?`)) return;
        run(sendCredentials, { userIds, ...o });
      }}
    >
      <div className="text-xs font-semibold text-ink-600">Send credentials to selected students (resets passwords)</div>
      <Options o={o} set={setO} />
      <button className="btn-outline btn-sm" disabled={pending || (!o.toStudents && !o.toCollege)}>{pending ? "Sending…" : "Reset passwords and send"}</button>
      <Result out={out} pending={pending} retry={() => run(retryCredentials, { token: last.current.token, toStudents: last.current.toStudents, toCollege: last.current.toCollege })} />
      {out.token && <DownloadCredentials token={out.token} />}
    </form>
  );
  function setOutError() { window.alert("Select at least one student."); }
}
