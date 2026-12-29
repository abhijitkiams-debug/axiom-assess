import Link from "next/link";
import { notFound } from "next/navigation";
import { showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import { isOpen, readPolicy } from "@/lib/policies/policies";
import AcceptPolicy from "@/components/AcceptPolicy";
import PolicyText from "@/components/PolicyText";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Policy" };

/** One policy, as it was published. `version`: an earlier one this person accepted. */
export default async function Policy({ params, searchParams: s }: { params: { policy: string }; searchParams: { version?: string } }) {
  const { viewer } = await requireEmployee();
  const p = await readPolicy(viewer, params.policy, typeof s.version === "string" ? s.version : undefined);
  if (!p?.mine) notFound();
  const { mine } = p, now = p.versionId === mine.versionId, open = now && isOpen(mine);
  if (!now && !mine.accepted.some((a) => a.versionId === p.versionId)) notFound(); // HR reads the others in the console
  return (
    <>
      <PageHeader title={<span className="break-words">{p.name}</span>} subtitle={`Version ${p.number}, from ${showDay(p.startsOn)}.${now ? "" : " An earlier version you accepted."}`} actions={<Link href="/my/documents" className="btn-ghost">My documents</Link>} />
      <div className="space-y-6">
        {p.fileName
          ? !open && <Card title="The policy"><a href={`/api/policy-files/${p.versionId}`} className="btn-outline max-w-full whitespace-normal [overflow-wrap:anywhere]">Open {p.fileName}</a></Card>
          : <Card><PolicyText body={p.body} /></Card>}
        {open && <Card title={mine.due ? `Accept it by ${showDay(mine.due)}` : "Accept it"}><AcceptPolicy key={p.versionId} versionId={p.versionId} file={p.fileName} /></Card>}
        {mine.accepted.length > 0 && (
          <Card title="What you accepted" pad={false}>
            <ul className="divide-y divide-ink-100">
              {mine.accepted.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-48">Version {a.number}, on {showDay(a.on)}{a.way === "PAPER" && ", on paper"}</span>
                  {a.versionId !== p.versionId && <Link href={`/my/documents/${p.id}?version=${a.versionId}`} className="btn-ghost btn-sm">Read version {a.number}</Link>}
                  {a.way === "PAPER" && <a href={`/api/policy-files/${a.id}`} className="btn-ghost btn-sm">Signed copy</a>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
