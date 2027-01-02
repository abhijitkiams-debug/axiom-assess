import { requireAccess } from "@/lib/auth";
import { sightOf } from "@/lib/sight";
import AssessmentForm from "@/components/AssessmentForm";
import { Card, PageHeader } from "@/components/ui";
import { BALANCED_MIX, DEFAULT_DIFFICULTY_MIX, DEFAULT_PROCTORING } from "@/lib/engine/config";
import { toIstInput } from "@/lib/time";
import { activeSubjectsForForm } from "@/lib/engine/select";
import { isHiringAdmin } from "@/lib/access";
import { collegeGroups } from "@/lib/groups-server";

export default async function NewAssessment() {
  const u = await requireAccess("TESTS", "MANAGE", "SUPER_ADMIN", "HR", "COLLEGE_ADMIN");
  const collegeAdmin = u.role === "COLLEGE_ADMIN";
  const start = new Date(Date.now() + 86_400_000);
  start.setUTCMinutes(0, 0, 0);
  return (
    <>
      <PageHeader kicker="Assessments" title="Create assessment" subtitle={collegeAdmin ? "This assessment will belong to your organisation." : "Shared across organisations. Assign it to the ones you need."} />
      <Card>
        <AssessmentForm
          subjects={await activeSubjectsForForm()}
          groupOptions={await collegeGroups(sightOf(u)?.organisations ?? undefined)}
          collegeAdmin={collegeAdmin}
          canAddCollege={isHiringAdmin(u)}
          v={{
            groups: { colleges: collegeAdmin && u.collegeId ? [u.collegeId] : [], branches: [], batches: [] },
            subjectMix: {},
            iqWeight: 50,
            kind: "APTITUDE",
            dsaCount: 20,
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
