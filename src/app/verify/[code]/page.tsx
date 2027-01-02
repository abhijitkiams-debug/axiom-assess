import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { certificateData } from "@/lib/certificate";
import { clientIp } from "@/lib/client-ip";
import { companyOfCertificate } from "@/lib/company";
import { runAs } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { Logo } from "@/components/Logo";
import Link from "next/link";

export const metadata = { title: "Verify certificate", robots: { index: false } };

export default async function Verify({ params }: { params: { code: string } }) {
  if (!(await rateLimit(`verify:${clientIp(headers()) || "unknown"}`, 60, 60_000))) notFound(); // as the shared list does
  const code = params.code.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 24);
  const company = code ? await companyOfCertificate(code) : null;
  const d = company ? await runAs(company, () => certificateData({ certificateCode: code })) : null;
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
      <Link href="/"><Logo /></Link>
      <div className="card mt-8 w-full p-8">
        {d ? (
          <>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-xl text-emerald-600">✓</div>
            <h1 className="font-display text-2xl font-semibold">Valid certificate</h1>
            <dl className="mt-6 space-y-2 text-left text-sm">
              <div className="flex justify-between"><dt className="text-ink-500">Name</dt><dd className="font-semibold">{d.name}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Organisation</dt><dd>{d.college}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-500">Test</dt><dd className="text-right">{d.title}</dd></div>
              {d.iq !== null && <div className="flex justify-between"><dt className="text-ink-500">Estimated IQ</dt><dd className="font-semibold">{d.iq}</dd></div>}
              {d.subjects.map((s) => <div key={s.name} className="flex justify-between"><dt className="text-ink-500">{s.name}</dt><dd className="font-semibold">{Math.round(s.percent)}%{s.passed !== null && (s.passed ? " · pass" : " · not passed")}</dd></div>)}
              <div className="flex justify-between"><dt className="text-ink-500">Issued</dt><dd>{d.date.toLocaleDateString("en-IN")}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-500">Certificate no.</dt><dd className="font-mono">{d.code}</dd></div>
            </dl>
          </>
        ) : (
          <>
            <h1 className="font-display text-2xl font-semibold">Certificate not found</h1>
            <p className="mt-2 text-sm text-ink-500">No certificate matches this code. Check it for typos. It may also have been withdrawn.</p>
          </>
        )}
      </div>
    </main>
  );
}
