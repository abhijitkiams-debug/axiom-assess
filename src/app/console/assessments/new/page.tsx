import { requireRole } from "@/lib/auth";
import AssessmentForm from "@/components/AssessmentForm";
import { Card, PageHeader } from "@/components/ui";
import { BALANCED_MIX, DEFAULT_DIFFICULTY_MIX, DEFAULT_PROCTORING } from "@/lib/engine/config";
import { toIstInput } from "@/lib/time";
import { activeSubjectsForForm } from "@/lib/engine/select";

export default async function NewAssessment() {
  const u = await requireRole("SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const start = new Date(Date.now() + 86_400_000);
  start.setUTCMinutes(0, 0, 0);
  return (
    <>
      <PageHeader kicker="Assessments" title="Create assessment" subtitle={u.role === "COLLEGE_ADMIN" ? "This assessment will belong to your college. You can target departments and batches after creating it." : "Platform-wide assessment. Assign it to colleges, departments and batches after creating it."} />
      <Card>
        <AssessmentForm
          subjects={await activeSubjectsForForm()}
          v={{
            subjectMix: {},
            iqWeight: 50,
            title: "",
            description: "",
            instructions: "Answer every question. You can navigate freely and flag questions for review. Keep your face visible and remain in full-screen mode.",
            durationMinutes: 45,
            questionCount: 40,
            negativeMarking: 0,
            categoryMix: BALANCED_MIX as Record<string, number>,
            difficultyMix: DEFAULT_DIFFICULTY_MIX,
            startsAt: toIstInput(start),
            endsAt: toIstInput(new Date(start.getTime() + 7 * 86_400_000)),
            certificateEnabled: true,
            showReview: false,
            proctoring: DEFAULT_PROCTORING,
          }}
        />
      </Card>
    </>
  );
}
