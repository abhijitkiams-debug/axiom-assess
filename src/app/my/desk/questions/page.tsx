import { notFound } from "next/navigation";
import { desksOf } from "@/lib/desks/desks";
import { requireEmployee } from "@/lib/people/guard";
import { DeskTabs, QuestionFigures, QuestionList, type QuestionsQuery } from "@/components/Questions";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Questions for my desk" };

/** The questions of the desks someone is on, whoever else they are: HR for everyone sees all desks under Desks. */
export default async function DeskQuestions({ searchParams: s }: { searchParams: QuestionsQuery }) {
  const { viewer } = await requireEmployee(), desks = await desksOf(viewer), me = { ...viewer, scope: null };
  if (!desks.length) notFound();
  return (
    <>
      <PageHeader title="My desk" subtitle={desks.map((d) => d.name).join(", ")} />
      <DeskTabs viewer={viewer} active="Questions" />
      <QuestionList viewer={me} s={s} base="/my/desk/questions" />
      <QuestionFigures viewer={me} />
    </>
  );
}
