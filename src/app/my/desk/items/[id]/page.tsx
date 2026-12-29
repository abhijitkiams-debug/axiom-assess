import { notFound } from "next/navigation";
import { itemFor } from "@/lib/desks/assets";
import { requireEmployee } from "@/lib/people/guard";
import { ItemPage } from "@/components/Items";

export const dynamic = "force-dynamic";
export const metadata = { title: "Item" };

export default async function DeskItem({ params, searchParams: s }: { params: { id: string }; searchParams: { do?: string; saved?: string } }) {
  const { viewer } = await requireEmployee();
  const item = await itemFor({ ...viewer, scope: null }, params.id);
  if (!item) notFound();
  return <ItemPage viewer={viewer} item={item} s={s} from="my" back={{ href: "/my/desk", label: "My desk" }} />;
}
