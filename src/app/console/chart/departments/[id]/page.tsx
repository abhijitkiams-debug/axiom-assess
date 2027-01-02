import Department from "@/components/Department";
import { requirePeople } from "@/lib/people/guard";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: { id: string }; searchParams: { on?: string; page?: string } }) {
  return <Department viewer={(await requirePeople("EMPLOYEES", "SEE")).viewer} base="/console/chart" id={params.id} s={searchParams} />;
}
