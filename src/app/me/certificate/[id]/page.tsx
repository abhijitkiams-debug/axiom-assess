import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { certificateData } from "@/lib/certificate";
import Certificate from "@/components/Certificate";
import PrintButton from "@/components/PrintButton";

export default async function CertificatePage({ params }: { params: { id: string } }) {
  const u = await requireRole("CANDIDATE");
  const d = await certificateData({ id: params.id });
  if (!d || d.candidateId !== u.id) notFound();
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <div className="no-print mb-6 flex items-center justify-between">
        <Link href={`/me/results/${params.id}`} className="text-sm text-ink-500 hover:text-ink-800">← Back to results</Link>
        <PrintButton />
      </div>
      <Certificate d={d} />
      <style>{`@page { size: A4 landscape; margin: 0; }`}</style>
    </main>
  );
}
