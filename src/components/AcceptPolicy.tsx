"use client";
import { useState } from "react";
import { acceptPolicy } from "@/app/my/document-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Field } from "@/components/ui";

/** `file`: the policy is a PDF, which has to be opened here before it can be accepted. */
export default function AcceptPolicy({ versionId, file }: { versionId: string; file: string | null }) {
  const [opened, setOpened] = useState(!file);
  return (
    <>
      {file && <p className="mb-5"><a href={`/api/policy-files/${versionId}`} onClick={() => setOpened(true)} className="btn-outline max-w-full whitespace-normal [overflow-wrap:anywhere]">Open {file}</a></p>}
      <ActionForm action={acceptPolicy} className="space-y-4">
        <input type="hidden" name="versionId" value={versionId} />
        <Field label="Your Axiom password"><input name="password" type="password" className="input max-w-md" maxLength={200} autoComplete="current-password" required /></Field>
        <Submit pending="Accepting…" disabled={!opened}>I have read it and accept</Submit>
        {!opened && <p className="text-sm text-ink-500">Open the PDF first.</p>}
      </ActionForm>
    </>
  );
}
