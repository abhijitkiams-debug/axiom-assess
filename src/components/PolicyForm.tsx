"use client";
import { useState } from "react";
import { OfferUpload } from "@/components/OfferForm";
import { Field } from "@/components/ui";

export type PolicyDraft = { body: string; fileName: string | null; startsOn: string; mustAccept: boolean; days: number; again: boolean; reviewOn: string | null };

/** The draft of a new policy, or of the next version of one (`id`). `later`: there is a published version already. */
export default function PolicyForm({ id, later, draft: d, groups, today }: { id?: string; later?: boolean; draft: PolicyDraft; groups: { id: string; name: string }[]; today: string }) {
  const [from, setFrom] = useState(d.fileName ? "file" : "text");
  const [must, setMust] = useState(d.mustAccept);
  return (
    <OfferUpload url="/api/policy-files" hidden={{ what: "draft", ...(id ? { id } : {}), ...(later ? {} : { again: 1 }) }} button="Save draft" to="/console/policies/[id]?saved=1">
      <div className="space-y-5">
        {!id && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input name="name" className="input" maxLength={80} placeholder="Code of conduct" autoComplete="off" required /></Field>
            <Field label="Who it is for"><select name="groupId" className="input" defaultValue=""><option value="">Everyone</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
          </div>
        )}
        <fieldset>
          <legend className="sr-only">Where the text comes from</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="from" value="text" checked={from === "text"} onChange={() => setFrom("text")} /> Write it here</label>
            <label className="flex items-center gap-2"><input type="radio" name="from" value="file" checked={from === "file"} onChange={() => setFrom("file")} /> Upload a PDF</label>
          </div>
        </fieldset>
        {from === "text" ? (
          <Field label="Policy" hint="Start a line with # to make it a heading. Leave an empty line between paragraphs."><textarea name="body" className="input min-h-96 leading-relaxed" maxLength={100000} defaultValue={d.fileName ? "" : d.body} required /></Field>
        ) : (
          <div>
            <Field label="PDF, up to 5 MB"><input name="file" type="file" accept=".pdf,application/pdf" className="block w-full text-sm" required={!d.fileName} /></Field>
            <p className="mt-2 break-words text-sm text-ink-500">{d.fileName ? `Now: ${d.fileName}. It stays unless you choose another. ` : ""}Text is easier to read on a phone. A scanned PDF is found by its name only.</p>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts on"><input name="startsOn" type="date" className="input" min={today} defaultValue={d.startsOn} required /></Field>
          <Field label="Look at it again on (optional)"><input name="reviewOn" type="date" className="input" defaultValue={d.reviewOn ?? ""} /></Field>
        </div>
        <div className="space-y-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="mustAccept" value="1" checked={must} onChange={(e) => setMust(e.target.checked)} /> People must accept it</label>
          {must && <div className="max-w-xs"><Field label="Days they have" hint="Counted from its start, or from the day someone joins or moves into the group. Leave doesn’t count."><input name="days" type="number" min={1} max={365} className="input" defaultValue={d.days} required /></Field></div>}
          {must && later && <label className="flex items-center gap-2"><input type="checkbox" name="again" value="1" defaultChecked={d.again} /> Also ask people who accepted an earlier version</label>}
        </div>
      </div>
    </OfferUpload>
  );
}
