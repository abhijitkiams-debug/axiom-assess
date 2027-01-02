"use client";
import { useFormState, useFormStatus } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/app/console/actions";
import { useReadOnly } from "./ReadOnly";

export function Submit({ children, className = "btn-primary", pending, disabled, confirm }: { children: ReactNode; className?: string; pending?: string; disabled?: boolean; confirm?: string }) {
  const { pending: p } = useFormStatus();
  if (useReadOnly()) return null;
  return (
    <button className={className} disabled={p || disabled} onClick={confirm ? (e) => { if (!window.confirm(confirm)) e.preventDefault(); } : undefined}>
      {p ? pending ?? "Saving…" : children}
    </button>
  );
}

export function Notice({ state }: { state: ActionResult }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p>;
  if (state.message) return <p role="status" className="whitespace-pre-wrap break-words rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>;
  return null;
}

/** A form bound to a `(prev, formData) => ActionResult` server action, with inline feedback. */
export function ActionForm({
  action,
  children,
  className,
  render,
  encType,
}: {
  action: (s: ActionResult, f: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  render?: (s: ActionResult) => ReactNode;
  encType?: string;
}) {
  const [state, formAction] = useFormState(action, undefined), at = useRef<HTMLFormElement>(null);
  // As with ActionButton below: where the form goes away with what it did, the keyboard stays at the marked card around it.
  useLayoutEffect(() => {
    const form = at.current;
    return () => { if (form?.contains(document.activeElement) || document.activeElement === document.body) form?.closest<HTMLElement>("[data-stay]")?.focus({ preventScroll: true }); };
  }, []);
  if (useReadOnly()) return null;
  return (
    <form ref={at} action={formAction} className={className} encType={encType}>
      {children}
      <div className="mt-4 space-y-3">
        <Notice state={state} />
        {render?.(state)}
      </div>
    </form>
  );
}

/** In a form's `render`: runs after each save, to empty it for the next. */
export function OnSaved({ state, run }: { state: ActionResult; run: () => void }) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each answer
  useEffect(() => { if (state?.ok) run(); }, [state]);
  return null;
}

/** Calls a bound server action with optional confirm(). */
export function ActionButton({
  action,
  children,
  className = "btn-outline btn-sm",
  confirm: confirmText,
  onResult,
}: {
  action: () => Promise<unknown>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  onResult?: (r: unknown) => void;
}) {
  const [pending, start] = useTransition();
  if (useReadOnly()) return null;
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirmText && !window.confirm(confirmText)) return;
        // The button goes away with what it did: the keyboard stays at the card around it, where that is marked.
        e.currentTarget.closest<HTMLElement>("[data-stay]")?.focus({ preventScroll: true });
        start(async () => {
          try {
            const r = await action();
            if (onResult) onResult(r);
            else if (r && typeof r === "object" && "error" in r && typeof r.error === "string") alert(r.error);
          } catch (e) {
            alert(e instanceof Error ? e.message : "Action failed");
          }
        });
      }}
    >
      {pending ? "…" : children}
    </button>
  );
}
