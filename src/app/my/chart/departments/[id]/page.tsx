import Department from "@/components/Department";
import { requireEmployee } from "@/lib/people/guard";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: { id: string }; searchParams: { on?: string; page?: string } }) {
  return <Department viewer={{ ...(await requireEmployee()).viewer, scope: null }} base="/my/chart" id={params.id} s={searchParams} />;
}
