import { waitingFor } from "@/lib/leave/requests";
import { requireEmployee } from "@/lib/people/guard";
import LeaveApprovals from "@/components/LeaveApprovals";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Approvals" };

export default async function Approvals() {
  const { viewer } = await requireEmployee();
  return (
    <>
      <PageHeader title="Approvals" subtitle="Leave that waits for your answer." />
      <LeaveApprovals rows={await waitingFor(viewer)} />
    </>
  );
}
