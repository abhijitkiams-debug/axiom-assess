import type { ReactNode } from "react";
import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { candidateWhere } from "@/lib/students";
import { isHiringAdmin, manages } from "@/lib/access";
import { requireAccess } from "@/lib/auth";
import { showNotice, showYears } from "@/lib/candidates/facts";
import { KIND_LABEL } from "@/lib/candidates/form";
import { addsOf, listCandidates, seesExperienced, type Tab } from "@/lib/candidates/list";
import { attemptsIn } from "@/lib/drive-access";
import { STAGE_LABEL, STAGE_TONE } from "@/lib/openings/state";
import type { SessionUser } from "@/lib/session";
import { collegesIn, ownCollege, sightOf } from "@/lib/sight";
import { SelectPage, SendSelected } from "@/components/SendCredentials";
import ResetPasswordButton from "@/components/ResetPasswordButton";
import { ActionButton, ActionForm, Submit } from "@/components/forms";
import { Badge, Card, cx, Empty, PageHeader, pageOf, Pager, Search, Tabs } from "@/components/ui";
import { resetPassword, saveMyCollegeContact, toggleUser } from "../actions";

export const dynamic = "force-dynamic";
const PAGE = 50;
const HERE = "/console/candidates";
const CELL = "max-md:block max-md:!border-0 max-md:!py-1"; // as on the employee import
const ROW = "relative block px-1 py-2.5 md:table-row md:p-0";
type Asked = { tab?: string; q?: string; college?: string; dept?: string; batch?: string; role?: string; page?: string };

/** Students and people with experience (experienced-candidates FR-5). Whoever may not see openings has students only, as before, and no tabs. */
export default async function Candidates({ searchParams: s }: { searchParams: Asked }) {
  const u = await requireAccess("CANDIDATES", "SEE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const both = seesExperienced(u), q = s.q?.trim().slice(0, 120) ?? "", adds = addsOf(u);
  // The filters are of students, so an address with one of them is theirs.
  const tab = !both || s.tab === "students" || (!s.tab && (s.college || s.dept || s.batch || s.role)) ? "students" : s.tab === "experienced" ? "experienced" : "all";
  const link = (t: string) => `${HERE}?${new URLSearchParams({ tab: t, ...(q && { q }) })}`;
  const kind = tab === "experienced" ? "?kind=experienced" : "";
  return (
    <>
      <PageHeader title="Candidates" subtitle={both ? "Students, and people with experience." : ownCollege(sightOf(u)) ? "The students of your organisation." : "The students you can open."} actions={
        <>
          {isHiringAdmin(u) && <Link href={`${HERE}/roles`} className="btn-ghost">Job roles</Link>}
          {(adds.students || adds.experienced) && <><Link href={`${HERE}/upload${kind}`} className="btn-outline">Upload a file</Link><Link href={`${HERE}/new${kind}`} className="btn-primary">Add candidate</Link></>}
        </>
      } />
      {both && <Tabs items={[{ href: link("all"), label: "All" }, { href: link("students"), label: "Students" }, { href: link("experienced"), label: "Experienced" }]} active={{ all: "All", students: "Students", experienced: "Experienced" }[tab]} />}
      {tab === "students" ? <Students u={u} s={s} both={both} /> : <Everyone u={u} tab={tab} q={q} page={pageOf(s.page)} />}
    </>
  );
}

/** A fact nobody gave is a dash in the table, and nothing on a phone. */
const Fact = ({ label, children }: { label?: string; children: ReactNode }) => <td className={cx(children ? CELL : "max-md:hidden", "break-words")}>{label && <span className="mr-2 text-xs text-ink-500 md:hidden">{label}</span>}{children || "—"}</td>;

/** One row a person: with an account, whatever they applied for. */
async function Everyone({ u, tab, q, page }: { u: SessionUser; tab: Tab; q: string; page: number }) {
  const { rows, total } = await listCandidates(u, { tab, q, page, size: PAGE });
  const edits = manages(u, "CANDIDATES"), accounts = rows.filter((r) => r.kind === "account").length, adds = addsOf(u);
  return (
    <div className="space-y-4">
      <Search q={q} tab={tab} placeholder="Name, email, phone or roll number" />
      {rows.length === 0 ? (
        q ? <Empty title="Nobody matches" body="Try part of a name, an email or a phone number." /> : <Empty title={tab === "all" ? "No candidates yet" : "Nobody with experience yet"} body={tab === "all" ? "Add one person, or upload a file." : "People who apply for a job show here, and those you add."} action={adds.students || adds.experienced ? <Link href={`${HERE}/new${tab === "experienced" ? "?kind=experienced" : ""}`} className="btn-primary">Add candidate</Link> : undefined} />
      ) : (
        <>
          <Card title={`${total.toLocaleString("en-IN")} ${total === 1 ? "person" : "people"}`} pad={false}>
            <table className="table block md:table">
              <thead className="sr-only md:not-sr-only md:table-header-group"><tr>{edits && <th scope="col" className="w-8">{accounts > 0 && <SelectPage />}</th>}<th scope="col">Name</th><th scope="col">Studies or works</th><th scope="col">Experience</th><th scope="col">Notice</th><th scope="col">Job</th></tr></thead>
              <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
                {rows.map((r) => (
                  <tr key={`${r.kind} ${r.id}`} className={ROW}>
                    {edits && <td className={cx(CELL, "max-md:absolute max-md:right-3 max-md:top-3")}>{r.kind === "account" && <input type="checkbox" name="sel" value={r.id} form="send-sel" aria-label={`Select ${r.name}`} />}</td>}
                    <td className={cx(CELL, "break-words max-md:pr-12")}><Link href={r.href} className="font-semibold hover:underline">{r.name}</Link>{!r.active && <Badge tone="red" className="ml-2">disabled</Badge>}<div className="text-xs text-ink-500">{r.email ?? r.phone ?? ""}</div></td>
                    <Fact>{[r.facts.title, r.facts.company].filter(Boolean).join(", ") || (r.student && r.organisation)}</Fact>
                    <Fact label="Experience">{r.fresher ? KIND_LABEL.FRESHER : showYears(r.facts.years)}</Fact>
                    <Fact label="Notice">{showNotice(r.facts.noticeDays)}</Fact>
                    <td className={cx(CELL, "break-words")}>
                      {r.jobs.length === 0 ? <span className="text-ink-500">{r.student ? "Student" : "No job yet"}</span> : (
                        <ul className="space-y-1">{r.jobs.slice(0, 3).map((j) => <li key={j.id} className="flex flex-wrap items-center gap-2"><Link href={j.href} className="hover:underline">{j.title}</Link><Badge tone={STAGE_TONE[j.stage]}>{STAGE_LABEL[j.stage]}</Badge></li>)}{r.jobs.length > 3 && <li className="text-xs text-ink-500">and {r.jobs.length - 3} more</li>}</ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {edits && accounts > 0 && <SendSelected key={`${tab} ${q} ${page}`} total={accounts} onPage={accounts} filter={{}} canDelete={isHiringAdmin(u)} />}
        </>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => `${HERE}?${new URLSearchParams({ tab,...(q && { q }), page: String(p) })}`} />
    </div>
  );
}

async function Students({ u, s, both }: { u: SessionUser; s: Asked; both: boolean }) {
  const scope = sightOf(u), own = ownCollege(scope);
  const edits = !!own || manages(u, "CANDIDATES");
  const page = pageOf(s.page);
  const q = s.q?.trim();
  const filter = { q, college: s.college, dept: s.dept, batch: s.batch, role: s.role };
  const where = candidateWhere(scope, { ...filter, jobRole: filter.role || undefined, students: both });
  const [total, rows, jobRoles, colleges] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({ where, orderBy: { name: "asc" }, skip: (page - 1) * PAGE, take: PAGE, include: { college: { select: { code: true } }, jobRoles: { select: { role: { select: { name: true } } } }, _count: { select: { attempts: { where: await attemptsIn(scope) } } } } }),
    prisma.jobRole.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.college.findMany({ where: collegesIn(scope), orderBy: { name: "asc" }, select: { id: true, name: true, departments: true, batches: true, placementContactName: true, placementContactEmail: true } }),
  ]);
  const depts = Array.from(new Set(colleges.flatMap((c) => c.departments)));
  const batches = Array.from(new Set(colleges.flatMap((c) => c.batches)));
  const asked = Object.fromEntries(Object.entries({ tab: "students", ...filter }).filter(([, v]) => v)) as Record<string, string>;
  return (
    <div className="space-y-4">
      <form className="card flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="tab" value="students" />
        <label className="block min-w-[200px] flex-1"><span className="label">Search</span><input name="q" defaultValue={q} className="input" placeholder="Name, email, roll number or login ID" /></label>
        {!own && <label className="block"><span className="label">Organisation</span><select name="college" defaultValue={s.college} className="input"><option value="">All</option>{colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <label className="block"><span className="label">Branch</span><select name="dept" defaultValue={s.dept} className="input"><option value="">All</option>{depts.map((d) => <option key={d}>{d}</option>)}</select></label>
        <label className="block"><span className="label">Batch</span><select name="batch" defaultValue={s.batch} className="input"><option value="">All</option>{batches.map((d) => <option key={d}>{d}</option>)}</select></label>
        {jobRoles.length > 0 && <label className="block"><span className="label">Role</span><select name="role" defaultValue={s.role} className="input"><option value="">All</option>{jobRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
        <button className="btn-dark">Filter</button>
      </form>
      {edits && rows.length > 0 && <SendSelected key={JSON.stringify(filter)} total={total} onPage={rows.length} filter={filter} canDelete={isHiringAdmin(u)} />}
      {rows.length === 0 ? <Empty title="No students match" body={edits ? "Clear the filters, or add students one by one or from a file." : "Clear the filters to see everyone."} /> : (
        <Card title={`${total.toLocaleString("en-IN")} ${total === 1 ? "student" : "students"}`} pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr>{edits && <th className="w-8"><SelectPage /></th>}<th>Name</th><th>Organisation</th><th>Roles</th><th>Branch · Batch</th><th>Login ID</th><th>Roll</th><th className="text-right">Attempts</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    {edits && <td><input type="checkbox" name="sel" value={c.id} form="send-sel" aria-label={`Select ${c.name}`} /></td>}
                    <td><Link href={`${HERE}/${c.id}`} className="font-semibold hover:underline">{c.name}</Link><div className="text-xs text-ink-400">{c.email ?? ""}</div></td>
                    <td>{c.college?.code}</td>
                    <td className="text-xs">{c.jobRoles.map((j) => j.role.name).sort().join(", ") || "—"}</td>
                    <td className="text-xs">{c.department ?? "—"} · {c.batch ?? "—"}</td>
                    <td className="font-mono text-xs">{c.loginId ?? "—"}</td>
                    <td className="font-mono text-xs">{c.rollNumber ?? "—"}</td>
                    <td className="text-right tabular-nums">{c._count.attempts}</td>
                    <td>{c.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>}</td>
                    <td className="whitespace-nowrap text-right">
                      <span className="inline-flex gap-2">
                        <ResetPasswordButton action={resetPassword.bind(null, c.id)} />
                        <ActionButton action={toggleUser.bind(null, c.id)} confirm={c.active ? "Disable this candidate?" : "Re-enable this candidate?"}>{c.active ? "Disable" : "Enable"}</ActionButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={(p) => `${HERE}?${new URLSearchParams({ ...asked, page: String(p) })}`} />
      {own && colleges[0] && (
        <Card title="Placement contact" className="max-w-md">
          <ActionForm action={saveMyCollegeContact} className="space-y-3">
            <div><label className="label" htmlFor="pc-name">Name</label><input id="pc-name" name="placementContactName" className="input" maxLength={120} defaultValue={colleges[0].placementContactName ?? ""} /></div>
            <div><label className="label" htmlFor="pc-email">Email</label><input id="pc-email" name="placementContactEmail" type="email" className="input" maxLength={200} defaultValue={colleges[0].placementContactEmail ?? ""} /></div>
            <Submit>Save contact</Submit>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
