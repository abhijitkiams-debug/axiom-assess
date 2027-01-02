import { requireAccess } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import { aiEnabled } from "@/lib/ai";
import { prisma } from "@/lib/db";
import AiDraftPanel from "@/components/AiDraftPanel";
import { Card, PageHeader } from "@/components/ui";

export default async function AiDraftPage() {
  await requireAccess("QUESTIONS", "MANAGE", ...HIRING_ROLES);
  return (
    <>
      <PageHeader kicker="Question bank" title="AI-assisted drafting" subtitle="AI drafts new text questions with believable wrong options. Drafts are saved inactive. Review and activate each one before it can appear in a paper." />
      <Card className="max-w-4xl"><AiDraftPanel enabled={await aiEnabled()} subjects={await prisma.subject.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } })} /></Card>
    </>
  );
}
