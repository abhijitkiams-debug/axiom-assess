import { requireRole } from "@/lib/auth";
import { HIRING_ROLES } from "@/lib/access";
import QuestionForm from "@/components/QuestionForm";
import { Card, PageHeader } from "@/components/ui";

export default async function NewQuestion() {
  await requireRole(...HIRING_ROLES);
  return (
    <>
      <PageHeader kicker="Question bank" title="New question" subtitle="Text questions with up to five options. Figure-based items come from the generator." />
      <Card className="max-w-3xl"><QuestionForm /></Card>
    </>
  );
}
