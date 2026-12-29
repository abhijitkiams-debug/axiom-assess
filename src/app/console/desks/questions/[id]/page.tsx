import { notFound } from "next/navigation";
import { questionFor } from "@/lib/desks/questions";
import { requireMover } from "@/lib/people/guard";
import { QuestionPage } from "@/components/Questions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Question" };

export default async function AnyQuestion({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; saved?: string } }) {
  const { viewer } = await requireMover();
  const question = await questionFor(viewer, params.id, "desk");
  if (!question) notFound();
  return <QuestionPage viewer={viewer} question={question} s={s} from="console" back={{ href: "/console/desks/questions", label: "Questions" }} />;
}
