import Link from "@/components/Link";
import { privateWaiting } from "@/lib/desks/questions";
import { requireMover } from "@/lib/people/guard";
import { QuestionList, type QuestionsQuery } from "@/components/Questions";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Questions for desks" };

/** For Company Admin and HR for everyone: ordinary questions of every desk, and only how many private ones wait (D8). */
export default async function AllQuestions({ searchParams: s }: { searchParams: QuestionsQuery }) {
  const { viewer } = await requireMover("ASSETS", "SEE"), waiting = await privateWaiting(viewer);
  return (
    <>
      <PageHeader title="Questions" subtitle="What people asked the desks." actions={<><Link href="/api/export/questions" className="btn-ghost">Download</Link><Link href="/console/desks" className="btn-ghost">Desks</Link></>} />
      {waiting.length > 0 && (
        <Card title="Private questions waiting" className="mb-6">
          <ul className="space-y-1 text-sm">{waiting.map((w) => <li key={w.desk} className="break-words text-ink-800">{w.desk}: {w.waiting}</li>)}</ul>
          <p className="mt-3 text-sm text-ink-500">Only who answers one and who leads the desk can read it. The download leaves them out.</p>
        </Card>
      )}
      <QuestionList viewer={viewer} s={s} base="/console/desks/questions" />
    </>
  );
}
