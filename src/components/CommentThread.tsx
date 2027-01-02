"use client";
import { useState, useTransition } from "react";
import { addComment, deleteComment, editComment } from "@/app/console/people-actions";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { useReadOnly } from "@/components/ReadOnly";
import { COMMENT_MAX } from "@/lib/comments";

export type CommentRow = {
  id: string;
  text: string;
  author: string | null; // null renders "former user"
  when: string;
  edited: boolean;
  attemptLabel: string | null;
  canEdit: boolean; // computed on the server at render time; actions re-check
  canDelete: boolean;
};

function Item({ c }: { c: CommentRow }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.text);
  const [err, setErr] = useState(""), looks = useReadOnly();
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await editComment(c.id, text);
      if (r?.error) setErr(r.error);
      else setEditing(false);
    });
  return (
    <li className="px-5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-400">
        <span className="font-semibold text-ink-700">{c.author ?? "former user"}</span>
        <span>{c.when}</span>
        {c.edited && <span>(edited)</span>}
        {c.attemptLabel && <span>· {c.attemptLabel}</span>}
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea className="input w-full" rows={3} maxLength={COMMENT_MAX} value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit comment" />
          {err && <p role="alert" className="text-xs text-rose-700">{err}</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save"}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditing(false); setText(c.text); setErr(""); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words text-ink-700">{c.text}</p>
      )}
      {!editing && !looks && (c.canEdit || c.canDelete) && (
        <div className="mt-2 flex gap-2">
          {c.canEdit && <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>}
          {c.canDelete && <ActionButton className="btn-ghost btn-sm" action={() => deleteComment(c.id)} confirm="Delete this comment?">Delete</ActionButton>}
        </div>
      )}
    </li>
  );
}

/** Staff-only thread. Text is rendered as plain React text, never HTML. */
export function CommentThread({
  candidateId,
  applicationId,
  comments,
  attemptOptions,
  fixedAttemptId,
  olderHref,
}: {
  candidateId?: string;
  applicationId?: string; // instead, until an applicant has an account

  comments: CommentRow[];
  attemptOptions?: { id: string; label: string }[];
  fixedAttemptId?: string;
  olderHref?: string;
}) {
  return (
    <div>
      <ActionForm action={addComment} className="px-5 py-4">
        {candidateId && <input type="hidden" name="candidateId" value={candidateId} />}
        {applicationId && <input type="hidden" name="applicationId" value={applicationId} />}
        {fixedAttemptId && <input type="hidden" name="attemptId" value={fixedAttemptId} />}
        <label className="label" htmlFor={`c-${fixedAttemptId ?? "new"}`}>Add a comment (staff only)</label>
        <textarea id={`c-${fixedAttemptId ?? "new"}`} name="text" className="input w-full" rows={3} maxLength={COMMENT_MAX} required />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {attemptOptions && attemptOptions.length > 0 && (
            <select name="attemptId" className="input" aria-label="Tag to attempt" defaultValue="">
              <option value="">Not tagged to an attempt</option>
              {attemptOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          )}
          <Submit pending="Adding…">Add comment</Submit>
        </div>
      </ActionForm>
      {comments.length === 0 ? (
        <p className="border-t border-ink-100 px-5 py-4 text-sm text-ink-500">No comments yet. Notes from staff appear here.</p>
      ) : (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">{comments.map((c) => <Item key={c.id} c={c} />)}</ul>
      )}
      {olderHref && <a href={olderHref} className="block border-t border-ink-100 px-5 py-3 text-xs font-semibold text-brand-600">Show older</a>}
    </div>
  );
}
