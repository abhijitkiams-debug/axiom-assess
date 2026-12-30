import Profile from "@/components/Profile";
import { requireEmployee } from "@/lib/people/guard";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  return <Profile viewer={{ ...(await requireEmployee()).viewer, scope: null }} base="/my/chart" id={params.id} />;
}
