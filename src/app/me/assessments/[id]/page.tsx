import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canTake, windowState } from "@/lib/engine/attempt";
import { parseProctoring } from "@/lib/engine/config";
import { sameText } from "@/lib/groups";
import { linkMismatch } from "@/lib/test-link";
import PreCheck from "@/components/PreCheck";
import { totalQuestions } from "@/lib/subjects";

export const dynamic = "force-dynamic";

export default async function Prepare({ params, searchParams }: { params: { id: string }; searchParams: { college?: string | string[] } }) {
  const u = await requireRole("CANDIDATE");
  const a = await canTake(u.id, params.id);
  // test-link: ?college=<CODE>; an unknown code is ignored and the normal rules apply.
  const code = typeof searchParams.college === "string" ? searchParams.college.trim().slice(0, 40) : "";
  const linkCollege = code ? await prisma.college.findFirst({ where: { code: sameText(code) }, select: { id: true, name: true } }) : null;
  if (linkMismatch(linkCollege, u.collegeId, !!a)) {
    return (
      <main className="mx-auto max-w-xl px-5 py-16">
        <div className="card p-6">
          <h1 className="text-lg font-semibold text-ink-900">This link is for {linkCollege!.name} students.</h1>
          <p className="mt-2 text-sm text-ink-600">Sign in with your own login, or ask your placement officer.</p>
          <form action="/api/auth/logout" method="post" className="mt-5"><button className="btn-primary btn-sm">Sign out</button></form>
        </div>
      </main>
    );
  }
  if (!a) notFound();
  const attempt = a.attempts[0];
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <PreCheck
        assessment={{ id: a.id, title: a.title, instructions: a.instructions, durationMinutes: a.durationMinutes, questionCount: totalQuestions(a.questionCount, a.subjectMix), negativeMarking: a.negativeMarking, open: windowState(a) === "open" }}
        proctoring={parseProctoring(a.proctoring)}
        candidateName={u.name}
        existing={attempt ? { id: attempt.id, status: attempt.status } : null}
      />
    </main>
  );
}
