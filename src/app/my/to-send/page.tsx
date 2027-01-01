import ToSendList from "@/components/ToSendList";
import { requireEmployee } from "@/lib/people/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "To send" };

export default async function MyToSend({ searchParams: s }: { searchParams: { said?: string } }) {
  const { user } = await requireEmployee();
  return <ToSendList u={user} said={s.said} />;
}
