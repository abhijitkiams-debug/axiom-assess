import Link from "next/link";
import { notFound } from "next/navigation";
import { desksOf } from "@/lib/desks/desks";
import { requireEmployee } from "@/lib/people/guard";
import { AddItem, ItemList, type ItemsQuery } from "@/components/Items";
import { DeskTabs } from "@/components/Questions";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "My desk" };

/** The items of the desks someone is on, whoever else they are: HR for everyone sees all desks under Assets. */
export default async function MyDesk({ searchParams: s }: { searchParams: ItemsQuery }) {
  const { viewer } = await requireEmployee();
  const desks = await desksOf(viewer);
  if (!desks.length) notFound();
  return (
    <>
      <PageHeader title="My desk" subtitle={desks.map((d) => d.name).join(", ")} actions={<><a href="/api/export/assets?mine=1" className="btn-ghost">Download</a><Link href="/my/desk?do=add" scroll={false} className="btn-primary">Add an item</Link></>} />
      <DeskTabs viewer={viewer} active="Items" />
      {s.do === "add" && <AddItem viewer={viewer} desks={desks} from="my" base="/my/desk" />}
      <ItemList viewer={{ ...viewer, scope: null }} s={s} desks={desks} base="/my/desk" item="/my/desk/items" />
    </>
  );
}
