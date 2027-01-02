import { randomUUID } from "node:crypto";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { isHiringAdmin } from "@/lib/access";
import { requireRole } from "@/lib/auth";
import { addsOf } from "@/lib/candidates/list";
import { jobsToAddTo } from "@/lib/candidates/import";
import { prisma } from "@/lib/db";
import { allOpenings } from "@/lib/openings/reach";
import { collegesIn, ownCollege, sightOf } from "@/lib/sight";
import AddStudent from "@/components/AddStudent";
import { AddExperienced, JobChoice } from "@/components/ExperiencedFields";
import { Part } from "@/components/ReadOnly";
import { Card, Empty, PageHeader, Tabs } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add candidate" };

const HERE = "/console/candidates/new";

/** One person: a student of an organisation, or somebody with experience (experienced-candidates FR-1). */
export default async function AddCandidate({ searchParams: s }: { searchParams: { kind?: string; job?: string } }) {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN", "STAFF"); // a company-made role needs Candidates or Openings at Manage
  const may = addsOf(u);
  if (!may.students && !may.experienced) notFound();
  const student = may.students && (s.kind !== "experienced" || !may.experienced);
  return (
    <Part edits>
      <PageHeader
        kicker={<Link href="/console/candidates" className="hover:underline">Candidates</Link>} title="Add candidate"
        subtitle={student ? "A student of one of your organisations. They get a sign-in for tests and drives." : "Someone with work experience. They get no sign-in until round 1."}
        actions={<Link href={`/console/candidates/upload?kind=${student ? "student" : "experienced"}`} className="btn-outline">Upload a file</Link>}
      />
      <div className="max-w-3xl">
        {may.students && may.experienced && <Tabs items={[{ href: `${HERE}?kind=student`, label: "Student" }, { href: `${HERE}?kind=experienced`, label: "Experienced" }]} active={student ? "Student" : "Experienced"} />}
        {student ? <Student u={u} /> : <Experienced u={u} job={s.job} />}
      </div>
    </Part>
  );
}

type User = Awaited<ReturnType<typeof requireRole>>;

async function Student({ u }: { u: User }) {
  const scope = sightOf(u), hr = isHiringAdmin(u), own = !!ownCollege(scope);
  const [colleges, roles] = await Promise.all([
    prisma.college.findMany({ where: { AND: [collegesIn(scope)], ...(own ? {} : { active: true }) }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, departments: true, batches: true } }),
    own ? [] : prisma.jobRole.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  if (!colleges.length) return <Empty title="Add an organisation first" body="Every student belongs to one, such as where they study." action={hr ? <Link href="/console/colleges" className="btn-primary">Organisations</Link> : undefined} />;
  return <Card><AddStudent colleges={colleges} pick={!own} canAdd={hr} roles={roles} /></Card>;
}

async function Experienced({ u, job = "" }: { u: User; job?: string }) {
  const jobs = await jobsToAddTo(u), none = allOpenings(u, "MANAGE");
  if (!jobs.length && !none) return <Empty title="No job is open" body="You can add people once a job you were given is open." action={<Link href="/console/openings" className="btn-outline">Openings</Link>} />;
  return (
    <Card>
      <AddExperienced formKey={randomUUID()}>
        <JobChoice jobs={jobs} none={none} chosen={jobs.some((o) => o.id === job) ? job : ""} />
      </AddExperienced>
    </Card>
  );
}
