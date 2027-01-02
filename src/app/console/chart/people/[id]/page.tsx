import Profile from "@/components/Profile";
import { requirePeople } from "@/lib/people/guard";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: { id: string } }) {
  return <Profile viewer={(await requirePeople("EMPLOYEES", "SEE")).viewer} base="/console/chart" id={params.id} />;
}
