"use client";
import { useEffect, useRef, useState } from "react";
import type { ActionResult } from "@/app/console/actions";
import { giveManySignIns } from "@/app/console/employee-actions";
import { ActionForm, Submit } from "@/components/forms";

const save = (file: string) => {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(file), (c) => c.charCodeAt(0))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  Object.assign(document.createElement("a"), { href: url, download: "sign-ins.xlsx" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** The passwords are only in this file, so it saves itself, and can be saved again until the page is left. */
export function Passwords({ state }: { state: ActionResult }) {
  const file = (state?.data as { file?: string } | undefined)?.file;
  const [files, setFiles] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!file) return;
    save(file);
    setFiles((all) => [...all, file]);
  }, [file]);
  useEffect(() => { box.current?.scrollIntoView({ block: "center" }); }, [files]); // the button pressed is up to a hundred rows below
  if (!files.length) return null;
  return (
    <div ref={box} className="flex flex-wrap items-center gap-3 text-sm text-ink-700">
      <span className="min-w-0 flex-1 basis-64">The one-time passwords are in the {files.length === 1 ? "file" : "files"} downloaded. They are kept nowhere else.</span>
      {files.map((f, i) => <button key={i} type="button" className="btn-outline btn-sm" onClick={() => save(f)}>{files.length === 1 ? "Download again" : `Download file ${i + 1} again`}</button>)}
    </div>
  );
}

/** Stays on the page when nobody is left to choose, so the last file can still be saved. */
export default function GiveSignIns({ people }: { people: { id: string; name: string; number: string; email: string }[] }) {
  return (
    <ActionForm action={giveManySignIns} className="flex flex-col-reverse" render={(s) => <Passwords state={s} />}>
      {people.length === 0 ? <p className="text-sm text-ink-500">Everyone who can have one has one.</p> : (
        <div>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {people.map((p) => (
              <li key={p.id}>
                <label className="flex items-start gap-3 py-2 text-sm">
                  <input type="checkbox" name="person" value={p.id} defaultChecked className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
                  <span className="min-w-0"><span className="block break-words font-semibold">{p.name} <span className="font-normal text-ink-500">{p.number}</span></span><span className="break-all text-ink-500">{p.email}</span></span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4"><Submit pending="Making passwords…">Give sign-ins and download passwords</Submit></div>
        </div>
      )}
    </ActionForm>
  );
}
