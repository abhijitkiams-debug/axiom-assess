import { removeMyDocument, saveMyDetails, signMyAppointment } from "@/app/my/joining-actions";
import DocumentUpload from "@/components/DocumentUpload";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { PrivateInputs } from "@/components/PrivateDetails";
import SignFields from "@/components/SignFields";
import { Badge, Card } from "@/components/ui";
import type { MyJoining as Mine } from "@/lib/offers/joining";
import type { Private } from "@/lib/people/changes";

const REVIEW = { WAITING: ["Sent", "gray"], ACCEPTED: ["Accepted", "green"], AGAIN: ["Send again", "amber"] } as const;

/** What a joiner fills in, sends and signs. `account`: what we know already, so nobody types it twice. */
export default function MyJoining({ joining: j, account, documents = true }: { joining: Mine; account?: Partial<Private>; documents?: boolean }) {
  const before = j.state === "ACCEPTED";
  const toSign = j.state === "JOINED" && j.letter && !j.signedId;
  const values = { ...j.details, personalEmail: j.details.personalEmail ?? account?.personalEmail ?? null, phone: j.details.phone ?? account?.phone ?? null };
  return (
    <>
      {toSign && (
        <Card title="Sign your appointment letter">
          <p className="mb-4 text-sm text-ink-700">Read the letter first. Signing it confirms the terms you work under.</p>
          <a href={`/api/offer-files/${j.letter!.id}`} className="btn-outline mb-6">Download appointment letter</a>
          <ActionForm key={j.letter!.id} action={signMyAppointment} className="space-y-5">
            <input type="hidden" name="id" value={j.offerId} />
            <input type="hidden" name="letter" value={j.letter!.id} />
            <SignFields name={j.name!} />
            <Submit pending="Signing…">Sign letter</Submit>
          </ActionForm>
        </Card>
      )}
      {before && (
        <Card title="Before you join: your details">
          <p className="mb-5 text-sm text-ink-700">HR needs these for your employee record. Save what you have, and come back for the rest.</p>
          <ActionForm action={saveMyDetails}>
            <input type="hidden" name="id" value={j.offerId} />
            <PrivateInputs values={values} />
            <div className="mt-5"><Submit>Save details</Submit></div>
          </ActionForm>
        </Card>
      )}
      {documents && j.documents.length > 0 && (
        <Card title={before ? "Before you join: your documents" : "Your documents"} pad={false}>
          <p className="px-5 pt-5 text-sm text-ink-700">Send a PDF, JPG or PNG, up to 5 MB each. Only you and HR can open them.{before && " If you don’t join, they are deleted 30 days later."}</p>
          <ul className="mt-2 divide-y divide-ink-100">
            {j.documents.map((d) => {
              const files = j.files.filter((f) => f.documentId === d.id);
              return (
                <li key={d.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-56 text-sm">
                      <p className="break-words font-semibold text-ink-900">{d.name}{!d.required && <span className="font-normal text-ink-500"> (optional)</span>}</p>
                      <p className="break-words text-ink-500">{d.why}</p>
                    </div>
                    <DocumentUpload ask={d.id} name={d.name} label={files.length ? "Add another" : "Choose file"} />
                  </div>
                  {files.length > 0 && (
                    <ul className="mt-3 space-y-3">
                      {files.map((f) => (
                        <li key={f.id} className="text-sm">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                            <a href={`/api/offer-files/${f.id}`} className="min-w-0 [overflow-wrap:anywhere] font-semibold text-brand-700 hover:underline">{f.name}</a>
                            <Badge tone={REVIEW[f.review][1]}>{REVIEW[f.review][0]}</Badge>
                            {f.review !== "ACCEPTED" && <DocumentUpload ask={d.id} name={f.name} label="Replace" replaces={f.id} />}
                            {f.review !== "ACCEPTED" && <ActionButton action={removeMyDocument.bind(null, f.id)} className="btn-ghost btn-sm" confirm={`Remove ${f.name}?`}>Remove<span className="sr-only"> {f.name}</span></ActionButton>}
                          </div>
                          {f.reviewReason && <p className="mt-1 break-words text-ink-900">HR asks for it again: {f.reviewReason}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
