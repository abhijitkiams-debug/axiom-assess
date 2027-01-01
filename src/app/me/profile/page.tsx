import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { EMPTY_PROFILE, ProfileInput, type Profile } from "@/lib/profile";
import { PageHeader } from "@/components/ui";
import { ProfileEditor } from "@/components/ProfileEditor";
import Reminders from "@/components/Reminders";
import { myReminders } from "@/lib/agent/reminders";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const u = await requireRole("CANDIDATE");
  const row = await prisma.candidateProfile.findUnique({ where: { userId: u.id } });
  let initial: Profile = EMPTY_PROFILE;
  if (row) {
    const r = ProfileInput.safeParse({ phone: row.phone ?? "", summary: row.summary, links: row.links, education: row.education, experience: row.experience, skills: row.skills });
    if (r.success) initial = r.data; // bad stored data falls back to an empty profile
  }
  const resume = await prisma.resumeFile.findUnique({ where: { userId: u.id }, select: { name: true, size: true, uploadedAt: true } }); // never the bytes
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <PageHeader kicker="Profile" title="About you" subtitle="Keep this up to date. The hiring team sees it with your results." />
      <ProfileEditor userId={u.id} resume={resume && { ...resume, uploadedAt: resume.uploadedAt.toISOString() }} initial={initial} />
      <div className="mt-6"><Reminders {...(await myReminders(u.id))} /></div>
    </main>
  );
}
