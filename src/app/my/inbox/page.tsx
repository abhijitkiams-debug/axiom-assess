import Inbox from "@/components/Inbox";
import { requireEmployee } from "@/lib/people/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbox" };

export default async function MyInbox({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <Inbox u={(await requireEmployee()).user} path="/my/inbox" s={searchParams} />;
}
