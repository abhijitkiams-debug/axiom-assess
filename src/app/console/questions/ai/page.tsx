import { requireRole } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai";
import { prisma } from "@/lib/db";
import AiDraftPanel from "@/components/AiDraftPanel";
import { Card, PageHeader } from "@/components/ui";

export default async function AiDraftPage() {
  await requireRole("SUPER_ADMIN");
  return (
    <>
      <PageHeader kicker="Question bank" title="AI-assisted drafting" subtitle="Claude drafts original text items with plausible distractors. Drafts are saved inactive — review and activate each one before it can appear in a paper." />
      <Card className="max-w-4xl"><AiDraftPanel enabled={await aiEnabled()} subjects={await prisma.subject.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })} /></Card>
    </>
  );
}
