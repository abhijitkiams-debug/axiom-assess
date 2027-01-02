import OrgChart, { type ChartQuery } from "@/components/OrgChart";
import { requirePeople } from "@/lib/people/guard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Organisation chart" };

export default async function Page({ searchParams }: { searchParams: ChartQuery }) {
  return <OrgChart viewer={(await requirePeople("EMPLOYEES", "SEE")).viewer} base="/console/chart" s={searchParams} />;
}
