import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { isHiringAdmin } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { candidateImport, jobsToAddTo, previewCandidates } from "@/lib/candidates/import";
import { addsOf } from "@/lib/candidates/list";
import { showNotice, showYears } from "@/lib/candidates/facts";
import { prisma } from "@/lib/db";
import { allOpenings } from "@/lib/openings/reach";
import { collegesIn, ownCollege, sightOf } from "@/lib/sight";
import { Agreed, JobChoice } from "@/components/ExperiencedFields";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import FromTop from "@/components/FromTop";
import ImportCandidates from "@/components/ImportCandidates";
import { Part } from "@/components/ReadOnly";
import { Card, cx, Empty, Field, PageHeader, Tabs } from "@/components/ui";
import { cancelUpload, saveUpload, uploadCandidates } from "../../candidate-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Upload candidates" };

const HERE = "/console/candidates/upload";
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "block px-1 py-2.5 md:table-row md:p-0";
const SHOWN = 100;
const people = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;
type User = Awaited<ReturnType<typeof requireRole>>;

/** Many at once: students of an organisation, or people with experience (experienced-candidates FR-7). */
export default async function UploadCandidates({ searchParams: s }: { searchParams: { kind?: string; id?: string; job?: string } }) {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "STAFF"); // a company-made role needs Candidates or Openings at Manage
  const may = addsOf(u);
  if (!may.students && !may.experienced) notFound();
  if (s.id) return may.experienced ? <Checked u={u} id={s.id} /> : notFound();
  const student = may.students && (s.kind !== "experienced" || !may.experienced);
  return (
    <Part edits>
      <PageHeader kicker={<Link href="/console/candidates" className="hover:underline">Candidates</Link>} title="Upload a file"
        subtitle={student ? "Students of one organisation. Each one gets a sign-in." : "People with work experience. You see who is new before anyone is saved."}
        actions={<Link href={`/console/candidates/new?kind=${student ? "student" : "experienced"}`} className="btn-outline">Add one person</Link>} />
      {may.students && may.experienced && <Tabs items={[{ href: `${HERE}?kind=student`, label: "Student" }, { href: `${HERE}?kind=experienced`, label: "Experienced" }]} active={student ? "Student" : "Experienced"} />}
      {student ? <Students u={u} /> : <Experienced u={u} job={s.job} />}
    </Part>
  );
}

async function Students({ u }: { u: User }) {
  const scope = sightOf(u), own = !!ownCollege(scope), hr = isHiringAdmin(u);
  const colleges = await prisma.college.findMany({ where: { AND: [collegesIn(scope)], ...(own ? {} : { active: true }) }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } });
  if (!colleges.length && !hr) return <Empty title="No organisation yet" body="HR adds the organisation first. Then you can upload its students." />;
  return <Card className="max-w-3xl"><ImportCandidates colleges={colleges} pick={!own} canAdd={hr} /></Card>;
}

async function Experienced({ u, job = "" }: { u: User; job?: string }) {
  const jobs = await jobsToAddTo(u), none = allOpenings(u, "MANAGE");
  if (!jobs.length && !none) return <Empty title="No job is open" body="You can add people once a job you were given is open." action={<Link href="/console/openings" className="btn-outline">Openings</Link>} />;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <ActionForm action={uploadCandidates} className="space-y-5">
          <JobChoice jobs={jobs} none={none} chosen={jobs.some((o) => o.id === job) ? job : ""} />
          <Field label="Excel or CSV file" hint="One row for each person. Up to 500 rows and 5 MB.">
            <input type="file" name="file" required accept=".xlsx,.csv,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-ink-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
          </Field>
          <Field label="How they came to you" hint="Such as an agency’s name. Used for the rows that don’t say."><input name="source" className="input" required maxLength={60} /></Field>
          <Agreed who="Everyone in this file" />
          <Submit pending="Reading the file…">Check the file</Submit>
        </ActionForm>
      </Card>
      <Card title="Good to know">
        <ul className="space-y-3 text-sm text-ink-700">
          <li>Start from our <Link href="/api/templates/experienced.xlsx" className="font-semibold text-brand-700 hover:underline">template</Link>, or use a job site’s own download.</li>
          <li>Each row needs a name, and an email or a phone number. Pay and ID columns are never read.</li>
          <li>Resumes can’t be in the file, but a link to one can.</li>
          <li>The file is kept encrypted, and deleted once you save or cancel, or after 7 days.</li>
        </ul>
      </Card>
    </div>
  );
}

async function Checked({ u, id }: { u: User; id: string }) {
  const b = await candidateImport(u, id);
  if (!b) notFound();
  const where = b.job ? b.job.title : "No job yet";
  return (
    <Part edits>
      <FromTop step={b.status} />
      <PageHeader kicker={<Link href="/console/candidates" className="hover:underline">Candidates</Link>} title={b.status === "DONE" ? "Saved" : "Look it over"} subtitle={<span className="break-words">{b.name}, into: {where}</span>}
        actions={b.status === "PREVIEW" && <ActionButton action={cancelUpload.bind(null, b.id)} className="btn-outline" confirm="Cancel this upload? The file is deleted and nobody is added.">Cancel upload</ActionButton>} />
      {b.status === "PREVIEW" ? <Preview u={u} id={b.id} /> : (
        <div className="max-w-3xl space-y-4">
          <Card title={`${people(b.made)} added`}>
            <p className="text-sm text-ink-700">{[b.left && `${b.left.toLocaleString("en-IN")} may be here already and ${b.left === 1 ? "was" : "were"} left out.`, b.refused && `${b.refused.toLocaleString("en-IN")} ${b.refused === 1 ? "row was" : "rows were"} refused.`].filter(Boolean).join(" ") || "Nobody was left out."}</p>
            <div className="mt-4 flex flex-wrap gap-2"><Link href={b.job ? `/console/openings/${b.job.id}` : "/console/candidates?tab=experienced"} className="btn-primary">{b.job ? "Open the job" : "See them"}</Link><Link href={`${HERE}?kind=experienced`} className="btn-outline">Upload another file</Link></div>
          </Card>
        </div>
      )}
    </Part>
  );
}

async function Preview({ u, id }: { u: User; id: string }) {
  const { fresh, here, bad, digest } = await previewCandidates(u, id);
  if (!fresh.length && !here.length) return <div className="space-y-6"><Refused rows={bad} /><Empty title="Nobody to add yet" body="Every row has a problem. Correct the file, then upload it again." /></div>;
  return (
    <ActionForm action={saveUpload}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="digest" value={digest} />
      <div className="space-y-6">
        {bad.length > 0 && <Refused rows={bad} />}
        {here.length > 0 && (
          <Card title={`${people(here.length)} may be here already`} pad={false}>
            <p className="px-5 pt-4 text-sm text-ink-600">They are left out. Tick someone to add them anyway.</p>
            <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="People who may be here already">
              {here.map((g) => {
                const known = g.told.filter((t) => t.text);
                return (
                  <li key={g.row} className="flex items-start gap-3 px-5 py-3 text-sm">
                    <input type="checkbox" name="also" value={g.row} id={`also-${g.row}`} className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" />
                    <div className="min-w-0 break-words">
                      <label htmlFor={`also-${g.row}`} className="font-semibold text-ink-900">{g.name}</label> <span className="text-ink-500">Row {g.row}, {g.email ?? g.phone}</span>
                      <p className="text-ink-600">{known.length ? <>May be: {known.map((t, i) => <span key={i}>{i > 0 && ", or "}{t.href ? <Link href={t.href} target="_blank" className="font-semibold text-brand-700 hover:underline">{t.text}</Link> : t.text}</span>)}</> : "These details are already in use here."}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        {fresh.length === 0 ? <Empty title="Nobody new in this file" body="Tick someone above to add them anyway." /> : (
          <Card title={`${people(fresh.length)} to add`} pad={false}>
            <table className="table block md:table">
              <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Name</th><th scope="col">Works as</th><th scope="col">Experience</th><th scope="col">Notice</th><th scope="col">How they came</th></tr></thead>
              <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                {fresh.slice(0, SHOWN).map((g) => (
                  <tr key={g.row} className={ROW}>
                    <td className={cx(CELL, "break-words")}><span className="font-semibold">{g.name}</span><div className="text-xs text-ink-500">{[g.email, g.phone].filter(Boolean).join(", ")}</div></td>
                    <td className={cx(CELL, "break-words")}>{[g.title, g.company].filter(Boolean).join(", ") || "—"}{g.city && <div className="text-xs text-ink-500">{g.city}</div>}</td>
                    <td className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">Experience</span>{showYears(g.years) ?? "—"}</td>
                    <td className={CELL}><span className="mr-2 text-xs text-ink-500 md:hidden">Notice</span>{showNotice(g.noticeDays) ?? "—"}</td>
                    <td className={cx(CELL, "break-words")}><span className="mr-2 text-xs text-ink-500 md:hidden">How they came</span>{g.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {fresh.length > SHOWN && <p className="border-t border-ink-100 px-5 py-3 text-sm text-ink-500">The first {SHOWN} are shown.</p>}
          </Card>
        )}
        <Submit pending="Saving…">{fresh.length ? `Add ${people(fresh.length)}${here.length ? " and those ticked" : ""}` : "Add those ticked"}</Submit>
      </div>
    </ActionForm>
  );
}

const Refused = ({ rows }: { rows: { row: number; name: string; why: string }[] }) => (
  <Card title={`${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "row is" : "rows are"} refused`} pad={false}>
    <ul className="max-h-96 divide-y divide-ink-100 overflow-y-auto" tabIndex={0} aria-label="Rows refused">{rows.map((r) => <li key={r.row} className="break-words px-5 py-3 text-sm"><span className="font-semibold">Row {r.row}{r.name && `, ${r.name}`}</span>: {r.why}</li>)}</ul>
  </Card>
);
