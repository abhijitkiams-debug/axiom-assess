import { notFound } from "next/navigation";
import { manages } from "@/lib/access";
import { itemFor } from "@/lib/desks/assets";
import { requireMover } from "@/lib/people/guard";
import { ItemPage } from "@/components/Items";

export const dynamic = "force-dynamic";
export const metadata = { title: "Item" };

export default async function AssetItem({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; saved?: string } }) {
  const { viewer, user } = await requireMover("ASSETS", "SEE");
  const item = await itemFor(viewer, params.id);
  if (!item) notFound();
  return <ItemPage viewer={viewer} item={item} s={manages(user, "ASSETS") ? s : {}} from="console" back={{ href: "/console/assets", label: "Assets" }} />;
}
