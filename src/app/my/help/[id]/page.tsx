import { notFound } from "next/navigation";
import { questionFor } from "@/lib/desks/questions";
import { requireEmployee } from "@/lib/people/guard";
import { QuestionPage } from "@/components/Questions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your question" };

export default async function MyQuestion({ params, searchParams: s }: { params: { id: string }; searchParams: { saved?: string } }) {
  const { viewer } = await requireEmployee();
  const question = await questionFor(viewer, params.id, "asker");
  if (!question) notFound();
  return <QuestionPage viewer={viewer} question={question} s={{ saved: s.saved }} back={{ href: "/my/help", label: "Help" }} />;
}
