import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { isId } from "@/lib/access";
import { prisma } from "@/lib/db";
import { offersFor, otherApprovers } from "@/lib/offers/access";
import { fieldLists } from "@/lib/field/lists";
import { listTemplates } from "@/lib/offers/templates";
import { offerFrom } from "@/lib/openings/openings";
import { LIVE } from "@/lib/offers/terms";
import { managerChoices, structureChoices } from "@/lib/people/access";
import { addDays } from "@/lib/people/fields";
import { requirePeople } from "@/lib/people/guard";
import { ActionForm, Submit } from "@/components/forms";
import OfferForm from "@/components/OfferForm";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { addOutside } from "../../offer-actions";

export const dynamic = "force-dynamic";

/** Without a candidate, it first asks who: that is someone hired outside a drive. */
export default async function NewOffer({ searchParams: s }: { searchParams: { candidate?: string; drive?: string; found?: string } }) {
  const { viewer } = await requirePeople("OFFERS", "MANAGE", "SALARY");
  const back = <Link href="/console/offers" className="btn-outline">Offers</Link>;
  if (!s.candidate) {
    return (
      <>
        <PageHeader title="Someone hired outside a drive" subtitle="We look for them first. If they are new, this makes their candidate account and sends them nothing." actions={back} />
        <Card className="max-w-xl">
          <ActionForm action={addOutside} className="space-y-4">
            <Field label="Email or login ID"><input name="who" className="input" maxLength={200} autoComplete="off" autoFocus required /></Field>
            <Field label="Name"><input name="name" className="input" maxLength={120} autoComplete="off" /></Field>
            <Field label="Phone (optional)"><input name="phone" type="tel" className="input" maxLength={40} autoComplete="off" /></Field>
            <Submit pending="Looking…">Continue</Submit>
          </ActionForm>
        </Card>
        <p className="mt-4 max-w-xl text-sm text-ink-500">Selected in a drive? Open the <Link href="/console/drives" className="font-semibold text-brand-700 hover:underline">drive’s Leaderboard</Link> and start from there, so the offer is linked to it.</p>
      </>
    );
  }
  if (!isId(s.candidate)) notFound();
  const [mandate, job, c, drive, items, people, templates, others, had] = await Promise.all([
    isId(s.drive) ? prisma.mandate.findFirst({ where: { opening: { driveId: s.drive } }, select: { id: true } }) : null,
    isId(s.drive) ? offerFrom(s.drive) : null,
    prisma.user.findFirst({ where: { id: s.candidate, role: "CANDIDATE" }, select: { id: true, name: true, email: true, loginId: true, profile: { select: { phone: true } } } }),
    isId(s.drive) ? prisma.drive.findUnique({ where: { id: s.drive }, select: { id: true, title: true, role: { select: { name: true } } } }) : null,
    structureChoices(), managerChoices(viewer), listTemplates(), otherApprovers(viewer), offersFor(viewer, { candidateId: s.candidate }),
  ]);
  if (!c) notFound();
  const missing = !items.LEGAL_ENTITY?.length ? "LEGAL_ENTITY" : !items.LOCATION?.length ? "LOCATION" : null;
  const live = had.find((o) => LIVE.includes(o.state) || o.state === "EXPIRED");
  const only = (k: "LEGAL_ENTITY" | "LOCATION") => (items[k]?.length === 1 ? items[k][0].id : "");
  return (
    <>
      <PageHeader title={<span className="break-words">Offer for {c.name}</span>} subtitle={[c.email ?? c.loginId, c.profile?.phone, drive && `Selected in ${drive.title}`].filter(Boolean).join(" · ")} actions={back} />
      {s.found && <p role="status" className="mb-6 rounded-lg bg-brand-50 px-3 py-2 text-sm text-ink-900">{c.name} already has a candidate account, so this uses it. Check that it’s the right person.</p>}
      {others === 0 && <p className="mb-6 rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900">You can prepare this, but nobody else can approve it yet. A second Company Admin can, or an HR user given access to employees.</p>}
      {live ? (
        <Empty title="They already have an offer" body={live.mayOpen ? "One person has one offer at a time. Change that one, or withdraw it." : "One person has one offer at a time. This one is for a place you don’t look after. A Company Admin can open it."} action={live.mayOpen ? <Link href={`/console/offers/${live.id}`} className="btn-primary">Open their offer</Link> : undefined} />
      ) : missing ? (
        <Empty title={`Add a ${missing === "LOCATION" ? "location" : "legal entity"} first`} body="Every offer names a legal entity and a location." action={<Link href={`/console/structure?kind=${missing}`} className="btn-primary">Set up structure</Link>} />
      ) : (
        <Card className="max-w-3xl">
          <OfferForm
            hidden={{ candidate: c.id, ...(drive && { drive: drive.id }) }} button="Save draft" choices={{ items, people }} templates={templates}
            agencies={mandate ? (await fieldLists()).filter((x) => x.kind === "AGENCY" && !x.off) : undefined}
            values={{ name: c.name, title: drive?.role.name ?? "", joinOn: "", answerBy: addDays(viewer.today, 7), LEGAL_ENTITY: only("LEGAL_ENTITY"), LOCATION: only("LOCATION"), EMPLOYMENT_TYPE: "PERMANENT", ...job }}
          />
        </Card>
      )}
    </>
  );
}
