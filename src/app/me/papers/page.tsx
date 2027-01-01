import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { myPapers, papersOf } from "@/lib/field/papers";
import { companyToday } from "@/lib/people/access";
import AskedPapers from "@/components/AskedPapers";
import { Empty } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your papers" };

/** The yes, then one card for each paper, made for the phone (field-hiring FR-B1, FR-B3). */
export default async function MyPapers() {
  const u = await requireRole("CANDIDATE"), [mine, today] = await Promise.all([myPapers(u), companyToday()]);
  const list = (await Promise.all(mine.map(async (m) => ({ ...m, papers: await papersOf(u, m.id) })))).flatMap(({ papers, ...m }) => (papers ? [{ ...m, papers }] : []));
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/me" className="text-sm font-semibold text-brand-700 hover:underline">Home</Link>
      <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight md:text-4xl">Your papers</h1>
      <div className="mt-8 space-y-6">
        {list.length === 0 ? <Empty title="Nothing to send" body="If we need papers from you, you find them here after your interviews." /> : list.map((m) => (
          <section key={m.id} aria-label={m.title}>
            {list.length > 1 && <h2 className="mb-3 break-words font-display text-lg font-semibold text-ink-900">{m.title}</h2>}
            <AskedPapers p={m.papers} today={today} />
          </section>
        ))}
      </div>
    </main>
  );
}
