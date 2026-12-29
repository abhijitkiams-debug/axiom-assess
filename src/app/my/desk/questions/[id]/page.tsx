import { notFound } from "next/navigation";
import { questionFor } from "@/lib/desks/questions";
import { requireEmployee } from "@/lib/people/guard";
import { QuestionPage } from "@/components/Questions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Question" };

export default async function DeskQuestion({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; saved?: string } }) {
  const { viewer } = await requireEmployee(), me = { ...viewer, scope: null };
  const question = await questionFor(me, params.id, "desk");
  if (!question) notFound();
  return <QuestionPage viewer={me} question={question} s={s} from="my" back={{ href: "/my/desk/questions", label: "Questions" }} />;
}
