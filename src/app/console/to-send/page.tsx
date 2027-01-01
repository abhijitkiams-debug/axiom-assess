import ToSendList from "@/components/ToSendList";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "To send" };

export default async function ConsoleToSend({ searchParams: s }: { searchParams: { said?: string } }) {
  return <ToSendList u={await requireRole(...CONSOLE_ROLES, "RECRUITER")} said={s.said} />;
}
