import Link from "next/link";
import { notFound } from "next/navigation";
import { HIRING_ROLES } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { reachesOpening } from "@/lib/openings/reach";
import { openingFor } from "@/lib/openings/openings";
import { addApplicant } from "../../../opening-actions";
import { ActionForm, Submit } from "@/components/forms";
import { Card, Empty, Field, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add someone" };

/** Someone who came another way: a call, a visit, an agency (openings FR-A9). */
export default async function AddApplicant({ params }: { params: { id: string } }) {
  const u = await requireAccess("OPENINGS", "MANAGE", ...HIRING_ROLES);
  const o = await openingFor(params.id);
  if (!o || !(await reachesOpening(u, o.id))) notFound();
  const back = `/console/openings/${o.id}`;
  return (
    <>
      <PageHeader kicker={<Link href={back} className="hover:underline">{o.drive.title}</Link>} title="Add someone" subtitle="For a person who came to you another way." />
      {o.state === "DRAFT" || o.state === "CLOSED" ? <Empty title={o.state === "DRAFT" ? "This job isn’t open yet" : "This job is closed"} body="Open it first, then add people." action={<Link href={back} className="btn-outline">Back to the job</Link>} /> : (
        <Card className="max-w-3xl">
          <ActionForm action={addApplicant}>
            <div className="space-y-4">
              <input type="hidden" name="id" value={o.id} />
              <Field label="Name"><input name="name" className="input" required maxLength={120} autoComplete="off" /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Email" hint="An email or a phone number is enough. They need an email before round 1."><input name="email" type="email" className="input" maxLength={200} autoComplete="off" /></Field>
                <Field label="Phone"><input name="phone" type="tel" className="input" maxLength={40} autoComplete="off" /></Field>
              </div>
              <Field label="How they came to you" hint="Such as “Walked in” or an agency’s name."><input name="source" className="input" required maxLength={60} /></Field>
              <Field label="Resume (optional)" hint="PDF or Word (.docx), up to 5 MB."><input name="file" type="file" className="input" accept=".pdf,.doc,.docx,application/pdf" /></Field>
              <Field label="A link (optional)"><input name="link" className="input" inputMode="url" maxLength={300} /></Field>
              <Field label="Note (optional)"><textarea name="note" className="input" rows={3} maxLength={2000} /></Field>
              <label className="flex items-start gap-3 text-sm text-ink-700"><input type="checkbox" name="agreed" value="yes" required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" /><span>They agreed to be considered for this job and to us keeping these details. If they don’t join, it is all deleted within 12 months of the job closing.</span></label>
              <Submit pending="Adding…">Add</Submit>
            </div>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
