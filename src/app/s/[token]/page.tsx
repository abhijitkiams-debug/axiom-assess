import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { companyOfShare } from "@/lib/company";
import { prisma, runAs } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/client-ip";
import { Logo } from "@/components/Logo";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** hiring-drives Part 2: public read-only list of a round's shortlisted / passed students (name, college, roll no only). */
export default async function SharedList({ params }: { params: { token: string } }) {
  const ip = clientIp(headers()) || "unknown";
  if (typeof params.token !== "string" || params.token.length < 20 || params.token.length > 64 || !(await rateLimit(`share:${ip}`, 60, 60_000))) notFound();
  const company = await companyOfShare(params.token);
  if (!company) notFound();
  const r = await runAs(company, () => prisma.driveRound.findUnique({
    where: { shareToken: params.token },
    select: {
      order: true, title: true, kind: true,
      drive: { select: { title: true, role: { select: { name: true } }, opening: { select: { id: true } } } },
      decisions: {
        where: { decision: { in: ["SHORTLISTED", "PASS"] } },
        select: { user: { select: { name: true, rollNumber: true, college: { select: { name: true } } } } },
      },
    },
  }));
  if (!r) notFound();
  const campus = !r.drive.opening;
  const rows = r.decisions.map((d) => d.user).sort((a, b) => (campus ? (a.college?.name ?? "").localeCompare(b.college?.name ?? "") : 0) || a.name.localeCompare(b.name));
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Logo />
      <h1 className="mt-6 text-2xl font-semibold">{r.drive.title}</h1>
      <p className="mt-1 text-sm text-ink-500">{r.drive.role.name} · Round {r.order}: {r.title} · {rows.length} {r.kind === "TEST" ? "shortlisted" : "selected"}</p>
      {rows.length === 0 ? <p className="mt-8 text-sm text-ink-500">Nobody is on this list yet.</p> : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-ink-100 bg-white">
          <table className="table">
            <thead><tr><th className="text-right">#</th><th>Name</th>{campus && <><th>Organisation</th><th>Roll no</th></>}</tr></thead>
            <tbody>{rows.map((u, i) => <tr key={i}><td className="text-right tabular-nums">{i + 1}</td><td>{u.name}</td>{campus && <><td>{u.college?.name ?? "—"}</td><td className="font-mono text-xs">{u.rollNumber ?? "—"}</td></>}</tr>)}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}
