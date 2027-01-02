import Inbox from "@/components/Inbox";
import { CONSOLE_ROLES } from "@/lib/access";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbox" };

export default async function ConsoleInbox({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <Inbox u={await requireRole(...CONSOLE_ROLES, "RECRUITER", "STAFF")} path="/console/inbox" s={searchParams} />; // what waits for themself, whatever the role
}
