import OrgChart, { type ChartQuery } from "@/components/OrgChart";
import { requireEmployee } from "@/lib/people/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organisation chart" };

/** As a colleague, whatever else they may do in the console: everyone, today. */
export default async function Page({ searchParams }: { searchParams: ChartQuery }) {
  return <OrgChart viewer={{ ...(await requireEmployee()).viewer, scope: null }} base="/my/chart" s={searchParams} />;
}
