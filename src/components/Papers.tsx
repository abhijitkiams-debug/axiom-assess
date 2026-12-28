import Link from "next/link";
import { Card } from "@/components/ui";
import type { Papers as Joined } from "@/lib/offers/joining";
import { showDay } from "@/lib/people/fields";

/** Letters and documents that go with a record: for HR who manage it, and for its own person. `hr`: with a way to the offer. */
export default function Papers({ papers, hr }: { papers: Joined[]; hr?: boolean }) {
  if (!papers.length) return null;
  return (
    <Card title="Letters and documents" pad={false}>
      {papers.map((p) => (
        <div key={p.offerId} className="border-t border-ink-100 px-5 py-4 text-sm first:border-0">
          <p className="break-words text-ink-500">{p.title}, joined {showDay(p.joinOn)}{hr && <>. <Link href={`/console/offers/${p.offerId}`} className="font-semibold text-brand-700 hover:underline">Open offer</Link></>}</p>
          <ul className="mt-2 space-y-2">{p.files.map((f) => <li key={f.id}><a href={`/api/offer-files/${f.id}`} className="break-words font-semibold text-brand-700 hover:underline">{f.label}</a></li>)}</ul>
        </div>
      ))}
    </Card>
  );
}
