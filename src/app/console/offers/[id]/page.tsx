import Link from "next/link";
import { notFound } from "next/navigation";
import { filesKept, findOffer, offerHistory, otherApprovers, type Offer } from "@/lib/offers/access";
import { joiningOf } from "@/lib/offers/joining";
import { manages, sees } from "@/lib/access";
import { typedFor } from "@/lib/offers/offers";
import { checksDocuments, mayDo, readsFile } from "@/lib/offers/reach";
import { fieldLists } from "@/lib/field/lists";
import { listTemplates } from "@/lib/offers/templates";
import { can, OFFER_LABEL, OFFER_TONE, type Action } from "@/lib/offers/terms";
import { managerChoices, pickLabel, structureChoices, type Viewer } from "@/lib/people/access";
import { showDay, toDay, TYPE_LABEL, type EmploymentType } from "@/lib/people/fields";
import { requireOffer } from "@/lib/people/guard";
import { getBaseUrl } from "@/lib/settings";
import CopyLink from "@/components/CopyLink";
import { ActionForm, Submit } from "@/components/forms";
import OfferForm, { OfferUpload } from "@/components/OfferForm";
import Opened from "@/components/Opened";
import { Part } from "@/components/ReadOnly";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import ShowPay from "@/components/ShowPay";
import { Badge, Card, Facts, Field, fmtDate, PageHeader } from "@/components/ui";
import { resetPassword } from "../../actions";
import { approveOffer, extendOffer, savePayment, sendOfferBack, submitOffer, withdrawOffer } from "../../offer-actions";
import { JoiningCards, JoiningPanel } from "./Joining";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? showDay(toDay(d)) : null);
const LINK = "font-semibold text-brand-700 hover:underline";
const NOTE = "mb-6 break-words rounded-lg bg-amber-50 px-3 py-2 text-sm text-ink-900";
const FileLink = ({ id, label }: { id: string; label: string }) => <a href={`/api/offer-files/${id}`} className={LINK}>{label}</a>;

/** What may be opened above the offer, one at a time. */
const PANELS: Record<string, Action[]> = { edit: ["edit", "revise"], back: ["sendBack"], extend: ["extend"], paper: ["answer"], withdraw: ["withdraw"], pay: ["pay"] };
const JOINING_PANELS: Record<string, Action> = { move: "prepare", check: "prepare", hold: "prepare", joined: "join", noshow: "join", again: "follow", task: "follow", letter: "appoint", signed: "appoint" };

export default async function OfferPage({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; saved?: string; file?: string; task?: string } }) {
  const { viewer, user } = await requireOffer();
  const o = await findOffer(viewer, params.id);
  if (!o) notFound();
  const v = o.now;
  const base = `/console/offers/${o.id}`;
  const may = (a: Action) => can(a, o.state, !!o.endedAt) && mayDo(user, a);
  const [history, others, origin, kept, j] = await Promise.all([offerHistory(o), otherApprovers(viewer, v), getBaseUrl(), filesKept(o), can("follow", o.state) && sees(user, "JOINING") ? joiningOf(o) : null]);
  const joinOn = j ? showDay(j.joinOn) : day(v.joinOn);
  const joining = j && s.do && Object.hasOwn(JOINING_PANELS, s.do) && may(JOINING_PANELS[s.do]) && (s.do !== "again" || checksDocuments(user)) ? s.do : null;
  const arrived = may("join") && !!j && j.joinOn <= viewer.today;
  const reads = readsFile(user, "LETTER"); // it says the salary
  const letter = v.letter && kept.has(v.letter.id) ? v.letter : null;
  const signed = v.signed && kept.has(v.signed.id) ? v.signed : null;
  const mandate = o.drive?.opening?.mandate, mayPay = !!mandate && may("pay") && !(v.approvedAt && v.pay && v.pay.savedAt <= v.approvedAt); // approved, it stands
  const panel = s.do && Object.hasOwn(PANELS, s.do) && PANELS[s.do].some(may) && (s.do !== "pay" || mayPay) ? s.do : null;
  const prepared = v.editorIds.includes(viewer.userId);
  const who = <><input type="hidden" name="id" value={o.id} /><input type="hidden" name="revision" value={o.revision} /></>;
  const open = (to: string, label: string, className = "btn-outline") => <Link href={`${base}?do=${to}`} scroll={false} className={className}>{label}</Link>;
  const inline = "contents [&>div:empty]:hidden [&>div]:order-last [&>div]:mt-0 [&>div]:basis-full";
  const message = `Hi ${v.name.split(" ")[0]}, your offer from ${v.entity.name} is ready. Sign in at ${origin}/login?next=/me/offer with ${o.candidate.email ?? o.candidate.loginId} to read it, and answer by ${showDay(o.answerBy)}.`;
  const old = o.versions.filter((x) => x.id !== v.id);
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3 break-words">{v.name}<Badge tone={OFFER_TONE[o.state]} className="font-sans leading-4 tracking-normal">{OFFER_LABEL[o.state]}</Badge></span>}
        subtitle={[v.title, v.location.name, joinOn && `${o.state === "JOINED" ? "joined" : "joins"} ${joinOn}`,`version ${o.live}`].filter(Boolean).join(" · ")}
        actions={
          <>
            {sees(user, "OFFERS") ? <Link href="/console/offers" className="btn-ghost">Offers</Link> : <Link href="/console/joining" className="btn-ghost">Joining</Link>}
            {may("withdraw") && open("withdraw", "Withdraw", "btn-ghost")}
            {may("answer") && open("paper", "Signed on paper")}
            {may("extend") && open("extend", "Change last day")}
            {may("revise") && open("edit", "New version")}
            {arrived && open("noshow", "Did not join")}
            {arrived && !j.hold && open("joined", "Joined", "btn-primary")}
            {o.state === "JOINED" && sees(user, "EMPLOYEES") && <Link href={`/console/employees/${o.employeeId}`} className="btn-outline">Employee record</Link>}
            {may("edit") && open("edit", "Edit")}
            {may("sendBack") && open("back", "Send back")}
            {may("submit") && <ActionForm action={submitOffer} className={inline}>{who}<Submit pending="Submitting…">Submit for approval</Submit></ActionForm>}
            {may("approve") && !prepared && <ActionForm action={approveOffer} className={inline}>{who}<Submit pending="Approving…" confirm={`Approve this offer? ${v.name} will be able to read and sign it.`}>Approve</Submit></ActionForm>}
          </>
        }
      />
      {s.saved && !panel && !joining &&<p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {o.state === "DRAFT" && v.returnReason && <p className={NOTE}>Sent back: {v.returnReason}</p>}
      {o.state === "DRAFT" && v.letterInput && !v.letterId && <p className={NOTE}>The letter isn’t made yet, because something it asks for is empty.{may("edit") && <> <Link href={`${base}?do=edit`} className="font-semibold underline">Edit the offer</Link> to fill it in.</>}</p>}
      {o.state === "DRAFT" && !v.editorIds.length && <p className={NOTE}>The hiring plan started this draft from the job. Check it, then add the joining date, the last day to answer and the letter with the salary.</p>}
      {o.state === "WAITING" && prepared && <p className={NOTE}>You prepared or changed this offer, so someone else has to approve it.{others === 0 && " Nobody else can yet: a second Company Admin can, or an HR user given access to this place."}</p>}
      {o.state === "EXPIRED" && o.endedAt && <p className={NOTE}>This offer expired over 30 days ago, so its letter is cleared. To offer again, withdraw it and make a new one.</p>}
      {panel && <Panel key={panel}panel={panel} o={o} base={base} who={who} viewer={viewer} />}
      <Part edits={manages(user, "JOINING")}>
        {joining && <Opened key={`${joining} ${s.file ?? ""} ${s.task ?? ""}`}><JoiningPanel panel={joining} o={o} j={j!} base={base} viewer={viewer} file={s.file} task={s.task} /></Opened>}
        {j && <JoiningCards o={o} j={j} base={base} viewer={viewer} user={user} />}
      </Part>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Terms">
            <Facts rows={[
              ["Job title", v.title], ["Legal entity", v.entity.name], ["Location", v.location.name], ["Department", v.department?.name], ["Grade", v.grade?.name], ["Designation", v.designation?.name], ["Cost centre", v.costCentre?.name],
              ["Manager", v.manager?.name], ["Employment type", v.employmentType && TYPE_LABEL[v.employmentType as EmploymentType]], ...(v.employer ? [["On whose payroll", `${v.employer.name}, an agency`] as [string, string]] : []), ["Joining date", day(v.joinOn)], ["Answer by", o.answerBy && showDay(o.answerBy)],
              ["Letter", letter ? (reads ? <FileLink id={letter.id} label="Download letter" /> : "Ready. It says the salary, which your role can’t open.") : v.letter && "Cleared"],
              ["Signed copy", signed ? (reads ? <FileLink id={signed.id} label="Download signed copy" /> : "Kept") : v.signed && "Cleared"],
            ]} />
            <p className="mt-4 text-sm text-ink-500">Each download is logged. Letters are cleared 30 days after an offer ends.</p>
          </Card>
          {mandate && reads && (
            <Card title="Salary" action={mayPay && open("pay", v.pay ? "Change" : "Record", "btn-outline btn-sm")}>
              {v.pay ? <ShowPay key={v.pay.savedAt.getTime()} offerId={o.id} versionId={v.id} /> : <p className="text-sm text-ink-700">{v.approvedAt ? "None was recorded when this was approved. Record it now." : "Not recorded yet. It can’t go for approval without one."}</p>}
              <p className="mt-4 text-sm text-ink-500">Each time someone looks at it is written down.</p>
            </Card>
          )}
          <Card title="Person">
            <Facts rows={[["Email", o.candidate.email], ["Login ID", o.candidate.loginId], ["Phone", o.candidate.profile?.phone], ["Hired from", o.drive ? (sees(user, "CAMPUS") ? <Link href={`/console/drives/${o.drive.id}`} className={LINK}>{o.drive.title}</Link> : o.drive.title) : "Outside a drive"], ["Last sign-in", o.candidate.lastLoginAt ? fmtDate(o.candidate.lastLoginAt) : "Never"]]} />
            <Link href={`/console/candidates/${o.candidateId}`} className={`mt-4 inline-block text-sm ${LINK}`}>Open candidate</Link>
          </Card>
        </div>
        <div className="space-y-6">
          {o.state === "SENT" && (
            <Card title="Tell them" action={<CopyLink url={message} label="Copy message" copied="Message copied" />}>
              <p className="break-words text-sm leading-relaxed text-ink-800">{message}</p>
              <p className="mt-3 text-sm text-ink-500">Axiom doesn’t send this for you. It says nothing about pay.</p>
              {(!o.candidate.lastLoginAt || o.candidate.mustChangePassword) && (
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <p className="mb-2 text-sm text-ink-700">{o.candidate.mustChangePassword ? "They have no password of their own. Any temporary one given before approval has stopped working, so give them a new one." : "They have never signed in. Give them a password if they don’t have one."} They set their own before they can sign.</p>
                  <Part edits={manages(user, "CANDIDATES")}><ResetPasswordButton action={resetPassword.bind(null, o.candidateId)} /></Part>
                </div>
              )}
            </Card>
          )}
          <Card title="What happened" pad={false}>
            <ol className="divide-y divide-ink-100">
              {history.map((l) => (
                <li key={l.id} className="px-5 py-3 text-sm">
                  <span className="font-medium text-ink-900">{l.text}</span>
                  <span className="block text-xs text-ink-500">{l.who}, {fmtDate(l.at)}</span>
                  {l.note && <p className="mt-1 whitespace-pre-line break-words text-ink-700">{l.note}</p>}
                </li>
              ))}
            </ol>
          </Card>
          {old.length > 0 && (
            <Card title="Earlier versions" pad={false}>
              <ul className="divide-y divide-ink-100 text-sm">
                {old.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <span className="min-w-0 break-words"><span className="font-medium">Version {x.number}</span> <span className="text-ink-500">{[x.title, x.location.name, day(x.joinOn), x.answer && "accepted"].filter(Boolean).join(" · ")}</span></span>
                    {reads && <span className="flex gap-3">{x.letter && kept.has(x.letter.id) && <FileLink id={x.letter.id} label="Letter" />}{x.signed && kept.has(x.signed.id) && <FileLink id={x.signed.id} label="Signed copy" />}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

async function Panel({ panel, o, base, who, viewer }: { panel: string; o: Offer; base: string; who: JSX.Element; viewer: Viewer }) {
  const cancel = <Link href={base} scroll={false} className="btn-ghost btn-sm">Cancel</Link>;
  const v = o.now;
  if (panel === "edit") {
    const from = typedFor(o);
    const [items, people, all] = await Promise.all([structureChoices(), managerChoices(viewer), listTemplates("OFFER", true)]);
    const revising = can("revise", o.state);
    return (
      <Card title={revising ? "New version" : "Edit offer"} action={cancel} className="mb-6">
        {revising && <p className={NOTE}>Version {o.live} stops counting as soon as you save{o.state === "ACCEPTED" ? ", although they accepted it" : ""}. The new one needs approval and their answer again.</p>}
        <OfferForm
          hidden={{ id: o.id, revision: o.revision }} button={revising ? `Save version ${o.live + 1}` : "Save draft"} choices={{ items, people }}
          templates={all.filter((t) => !t.retired || t.id === from?.templateId)} typed={from?.typed} templateId={from?.templateId} uploaded={from ? undefined : v.letter?.name}
          agencies={o.drive?.opening?.mandate ? (await fieldLists()).filter((x) => x.kind === "AGENCY" && (!x.off || x.id === v.employerId)) : undefined}
          values={{
            employerId: v.employerId ?? "",
            name: v.name, title: v.title, joinOn: v.joinOn ? toDay(v.joinOn) : "", answerBy: o.answerBy ?? "", LEGAL_ENTITY: v.entityId, LOCATION: v.locationId, DEPARTMENT: v.departmentId ?? "", GRADE: v.gradeId ?? "",
            DESIGNATION: v.designationId ?? "", COST_CENTRE: v.costCentreId ?? "", MANAGER: v.manager ? pickLabel(v.manager) : "", EMPLOYMENT_TYPE: v.employmentType ?? "",
          }}
        />
      </Card>
    );
  }
  if (panel === "pay") {
    const money = (name: string, label: string, required = false) => <Field label={label}><input name={name} type="number" inputMode="numeric" min={required && name === "base" ? 1 : 0} step={1} max={99999999} className="input" required={required} autoComplete="off" autoFocus={name === "base"} /></Field>;
    return (
      <Card title="Salary" action={cancel} className="mb-6">
        <ActionForm action={savePayment}>
          {who}
          {v.pay && <p className={NOTE}>One is saved. What you enter takes its place, so fill in all of it.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {money("base", "Base pay, ₹ a month", true)}{money("variable", "Variable pay, ₹ a month", true)}{money("pf", "Provident fund, ₹ a month (empty: none)")}{money("tds", "TDS, ₹ a month (optional)")}
            <Field label="Agency’s fee, % (optional)"><input name="fee" type="number" inputMode="decimal" min={0} max={100} step={0.01} className="input" autoComplete="off" /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">Kept encrypted. A letter made from a template says the base, variable and provident fund. It never says the TDS or the agency’s fee.</p>
          <div className="mt-4"><Submit>Save salary</Submit></div>
        </ActionForm>
      </Card>
    );
  }
  if (panel === "paper") {
    return (
      <Card title="Signed on paper" action={cancel} className="mb-6">
        <OfferUpload url={`/api/offers/${o.id}/paper`} hidden={{ revision: o.revision }} button="Record acceptance">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Signed copy: PDF, JPG or PNG, up to 5 MB"><input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block w-full text-sm" required /></Field>
            <Field label="Why it wasn’t signed here"><input name="note" className="input" maxLength={500} required /></Field>
          </div>
          <p className="mt-3 text-sm text-ink-500">This accepts version {o.live} for {v.name}. It stays marked as signed on paper, with your name.</p>
        </OfferUpload>
      </Card>
    );
  }
  if (panel === "extend") {
    return (
      <Card title="Change last day to answer" action={cancel} className="mb-6">
        <ActionForm action={extendOffer}>
          {who}
          <div className="max-w-xs"><Field label="Last day to answer"><input name="answerBy" type="date" className="input" defaultValue={o.answerBy ?? ""} min={viewer.today} max={v.joinOn ? toDay(v.joinOn) : undefined} autoFocus required /></Field></div>
          <p className="mt-3 text-sm text-ink-500">If the letter itself prints a last day, it still shows the old one. Start a new version to change the letter.</p>
          <div className="mt-4"><Submit>Save</Submit></div>
        </ActionForm>
      </Card>
    );
  }
  const back = panel === "back";
  const effect = back ? "Whoever prepared it sees this."
    : `This ends the offer for good${o.state === "ACCEPTED" ? ", although they accepted it" : ""}. ${o.state === "DRAFT" || o.state === "WAITING" ? "" : "They see that it was withdrawn, but not why. "}You can make a new offer later.`;
  return (
    <Card title={back ? "Send back" : "Withdraw offer"} action={cancel} className="mb-6">
      <ActionForm action={back ? sendOfferBack : withdrawOffer}>
        {who}
        <Field label={back ? "What has to change" : "Why"}><textarea name="reason" className="input" rows={3} maxLength={500} autoFocus required /></Field>
        <p className="mt-3 text-sm text-ink-500">{effect}</p>
        <div className="mt-4"><Submit className={back ? "btn-primary" : "btn-danger"}>{back ? "Send back" : "Withdraw offer"}</Submit></div>
      </ActionForm>
    </Card>
  );
}
