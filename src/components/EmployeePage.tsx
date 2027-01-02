import type { ReactNode } from "react";
import { showDay, toDay } from "@/lib/people/fields";
import type { Glance } from "@/lib/people/glance";
import { howLong, isLinkedIn, type About } from "@/lib/people/look";
import { Out, QuickLinks, TopCard } from "./CandidateProfile";
import Link from "./Link";
import { Card } from "./ui";

/* One look for somebody who works here (employee-profile FR-1 to FR-3): HR's page and their own. */

type Top = {
  p: { id: string; name: string; number: string; status: string; workEmail: string | null; joinedOn: Date };
  today: string; line: string; manager?: string; photo: boolean; about?: About; share?: number; under?: ReactNode; tools?: ReactNode;
};
export function EmployeeTop({ p, today, line, manager, photo, about, share, under, tools }: Top) {
  const joined = toDay(p.joinedOn), here = p.status === "active" || p.status === "notice", linkedIn = about?.links?.find(isLinkedIn);
  return (
    <TopCard id={p.id} name={p.name} photo={photo} line={line} share={share} under={under} tools={tools} facts={[
      ["number", "Employee number", p.number],
      ["mail", "Work email", p.workEmail && <a href={`mailto:${p.workEmail}`} className="break-all font-semibold text-brand-700 hover:underline">{p.workEmail}</a>],
      ["person", "Manager", manager && `Reports to ${manager}`],
      ["wait", "Joined", p.status === "joining" ? `Joins on ${showDay(joined)}` : `Joined ${showDay(joined)}${here ? `, ${howLong(joined, today)}${joined === today ? "" : " ago"}` : ""}`],
      ["link", "LinkedIn", linkedIn && <Out href={linkedIn} />],
    ]} />
  );
}

export type PagePart = { key: string; title: string; show: ReactNode };
/** The parts that are there, and the way to each. A part that is empty for this reader is left out by the page. */
export function EmployeeParts({ parts }: { parts: (PagePart | false | null | undefined)[] }) {
  const here = parts.filter((x): x is PagePart => !!x);
  return (
    <div className="mt-5 grid grid-cols-1 items-start gap-5 xl:grid-cols-[170px_minmax(0,1fr)]">
      <QuickLinks links={here} from="xl" />
      <div className="min-w-0 space-y-5">{here.map((x) => <div key={x.key} id={`p-${x.key}`} className="scroll-mt-28 space-y-5">{x.show}</div>)}</div>
    </div>
  );
}

/** A line each, and the page it leads to (FR-14). A line without an address isn't for this reader. */
export function TimeCard({ g, leave, attendance, policies }: { g: Glance; leave?: string; attendance?: string; policies?: string }) {
  const rows = [
    leave && { what: "Leave left this year", said: g.leave ?? "Nothing to show yet", to: leave, go: "Leave" },
    attendance && { what: "Attendance this month", said: g.attendance ?? "Nothing to show yet", to: attendance, go: "Attendance" },
    policies && g.policies !== null && { what: "Policies to accept", said: g.policies ? String(g.policies) : "None", to: policies, go: "Policies" },
  ].filter((x) => !!x);
  return (
    <Card title="Time and leave" pad={false}>
      <ul className="divide-y divide-ink-100 text-sm">
        {rows.map((r) => (
          <li key={r.what} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
            <span className="min-w-0 break-words"><span className="block text-ink-500">{r.what}</span><span className="font-medium text-ink-900">{r.said}</span></span>
            <Link href={r.to} className="btn-outline btn-sm">{r.go}</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
