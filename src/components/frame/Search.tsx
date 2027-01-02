"use client";
import { Search as SearchIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fits, loadsAfresh, type Entry } from "@/lib/lit";
import type { FoundKind } from "@/lib/search";
import { cx } from "../ui";
import Go from "./Go";

type Option = { href: string; label: string; note?: string };
const WAIT = 200, PAGES = 6, FEW = 5; // ms after the last key; pages shown at most; records the server sends of a kind, so with fewer there are no more

/** Pages and things to do at once, records a moment later (easy-to-use FR-1). The server decides who finds what. */
export default function Search({ pages }: { pages: (Entry & { where: string })[] }) {
  const path = usePathname(), router = useRouter(), ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState(""), [kinds, setKinds] = useState<FoundKind[]>([]), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), [at, setAt] = useState(0);
  const typed = q.trim(), enough = typed.length > 1;

  useEffect(() => ref.current?.close(), [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (!ref.current?.open) ref.current?.showModal(); } };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    setWrong("");
    if (!enough) { setKinds([]); setBusy(false); return; }
    setBusy(true); // what was found before stays until the answer comes
    const stop = new AbortController(), timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: typed }), signal: stop.signal }), said = await r.json();
        if (stop.signal.aborted) return;
        setKinds(r.ok ? said.kinds : []);
        if (!r.ok) setWrong(r.status === 401 ? "You’ve been signed out. Load the page again." : "Records couldn’t be searched just now.");
      } catch {
        if (stop.signal.aborted) return;
        setKinds([]); setWrong("Records couldn’t be searched. Check your connection.");
      }
      setBusy(false);
    }, WAIT);
    return () => { clearTimeout(timer); stop.abort(); }; // an answer to older words is dropped
  }, [typed, enough]);

  const found: { title: string; options: Option[]; failed?: true }[] = [
    { title: "Pages", options: fits(typed, pages).slice(0, PAGES).map((p) => ({ href: p.href, label: p.label, note: p.where })) },
    ...kinds.map((k) => ({ title: k.title, failed: k.failed, options: [...k.items, ...(k.all && k.items.length >= FEW ? [{ href: k.all, label: `All results in ${k.title.toLowerCase()}` }] : [])] })),
  ];
  const groups = typed ? found.filter((g) => g.options.length > 0 || g.failed) : [], all = groups.flatMap((g) => g.options), on = Math.min(at, all.length - 1), missed = groups.some((g) => g.failed);
  useEffect(() => { document.getElementById(`find-${on}`)?.scrollIntoView({ block: "nearest" }); }, [on]);

  const close = () => ref.current?.close();
  const go = (href: string) => { close(); if (loadsAfresh(path, href)) location.assign(href); else router.push(href); };
  const key = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !all.length) return;
    const to = e.key === "ArrowDown" ? (on + 1) % all.length : e.key === "ArrowUp" ? (on - 1 + all.length) % all.length : null;
    if (to !== null) { e.preventDefault(); setAt(to); }
    else if (e.key === "Enter") { e.preventDefault(); if (!busy || on < found[0].options.length) go(all[on].href); } // until the answer comes, the records are for older words
  };
  let n = 0;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => ref.current?.showModal()} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border border-ink-200 bg-white px-3.5 text-left text-sm text-ink-500 transition hover:border-ink-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:max-w-md lg:min-h-10">
        <SearchIcon aria-hidden className="h-4 w-4 shrink-0" /><span className="truncate">Search</span><kbd className="ml-auto hidden font-sans text-xs text-ink-500 lg:block">Ctrl or ⌘ K</kbd>
      </button>
      <dialog ref={ref} aria-label="Search" onClose={() => { setQ(""); setAt(0); }} onClick={(e) => e.target === ref.current && close()} className="m-0 h-dvh max-h-none w-full max-w-none bg-white p-0 text-ink-900 shadow-card backdrop:bg-ink-950/60 sm:mx-auto sm:mt-20 sm:h-fit sm:max-w-xl sm:rounded-2xl">
        <div className="p-4">
          <label className="label" htmlFor="find">Search</label>
          <div className="flex gap-2">
            <input id="find" className="input" role="combobox" aria-expanded={all.length > 0} aria-controls="found" aria-autocomplete="list" aria-activedescendant={all.length ? `find-${on}` : undefined} autoFocus autoComplete="off" spellCheck={false} maxLength={80} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={key} />
            <button type="button" className="btn-ghost min-h-11" onClick={close}>Close</button>
          </div>
        </div>
        <div className="border-t border-ink-100 px-2 py-3 sm:max-h-96 sm:overflow-y-auto">
          <p role="status" className={cx("px-3 text-sm text-ink-500", all.length > 0 && "sr-only")}>
            {!typed ? "A person by name, number or email, a job, a drive, or something to do, such as “apply leave”." : busy && !all.length ? "Looking…" : all.length ? `${all.length} found${missed ? ". Some lists couldn’t be searched" : ""}` : wrong ? "" : missed ? "Some lists couldn’t be searched just now." : enough ? `Nothing found for “${typed}”.` : "Type one more letter to search for people and jobs."}
          </p>
          {wrong && <p role="alert" className="mx-3 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{wrong}</p>}
          <div id="found" role="listbox" aria-label="Found" aria-busy={busy}>
            {groups.map((g, i) => (
              <div key={g.title} role="group" aria-labelledby={`found-${i}`} className={cx(i > 0 && "mt-3")}>
                <p id={`found-${i}`} className="px-3 pb-1 text-sm font-semibold text-ink-500">{g.title}</p>
                {g.failed && <p className="px-3 py-2 text-sm text-rose-700">Couldn’t be searched just now.</p>}
                {g.options.map((o) => {
                  const k = n++;
                  return (
                    <Go key={`${o.href} ${o.label}`} id={`find-${k}`} role="option" aria-selected={k === on} tabIndex={-1} href={o.href} onClick={close} className={cx("flex min-h-11 flex-wrap items-center gap-x-3 rounded-lg px-3 py-2 text-sm", k === on ? "bg-brand-50" : "hover:bg-ink-50")}>
                      <span className="min-w-0 break-words font-medium text-ink-900">{o.label}</span>{o.note && <span className="min-w-0 break-words text-ink-600">{o.note}</span>}
                    </Go>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
