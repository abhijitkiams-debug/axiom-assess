import Link from "next/link";
import { getHelp } from "@/lib/desks/help-setup";
import { askChoices, myQuestions } from "@/lib/desks/questions";
import { PAGE } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { requireEmployee } from "@/lib/people/guard";
import AskFields from "@/components/AskFields";
import { Standing } from "@/components/Questions";
import SendForm from "@/components/SendForm";
import { Badge, Card, Empty, PageHeader, Pager, pageOf } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help" };

/** Ask a desk, and what someone asked before (FR-C2, FR-C3). Who to contact about harassment comes first: that is no question for a desk (D9). */
export default async function Help({ searchParams: s }: { searchParams: { page?: string } }) {
  const { viewer } = await requireEmployee(), page = pageOf(s.page);
  const [kinds, { contact }, { rows, total }] = await Promise.all([askChoices(viewer), getHelp(), myQuestions(viewer, page)]);
  return (
    <>
      <PageHeader title="Help" subtitle="Ask, and see who has your question and when an answer is due." />
      {contact && <Card title="Harassment at work" className="mb-6"><p className="text-sm text-ink-700">This doesn’t go to a desk. Contact:</p><p className="mt-1 whitespace-pre-wrap break-words text-sm font-medium text-ink-900">{contact}</p></Card>}
      {!kinds.length && !total ? <Empty title="Your company hasn’t set up a helpdesk yet." /> : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {kinds.length > 0 && <Card title="Ask a question"><SendForm to="/my/help" label="Ask"><AskFields kinds={kinds} /></SendForm></Card>}
          <Card title="Your questions" pad={false}>
            {!rows.length && <p className="px-5 py-4 text-sm text-ink-500">None yet.</p>}
            <ul className="divide-y divide-ink-100">
              {rows.map((q) => (
                <li key={q.id} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-1"><Link href={`/my/help/${q.id}`} className="mr-1 min-w-0 break-words font-semibold text-ink-900 hover:underline">{q.subject}</Link>{q.unread && <Badge tone="green">New reply</Badge>}<Standing q={q} mine /></div>
                  <p className="mt-1 break-words text-ink-500">{q.kind}, {q.desk}. {q.closedOn ? `Closed ${showDay(q.closedOn)}.` : `With ${q.answerer ?? "nobody yet"}.${q.due ? ` Answer due ${showDay(q.due)}.` : ""}`}</p>
                </li>
              ))}
            </ul>
            {total > PAGE && <div className="px-5 pb-4"><Pager page={page} total={total} size={PAGE} link={(n) => `/my/help?page=${n}`} /></div>}
          </Card>
        </div>
      )}
    </>
  );
}
