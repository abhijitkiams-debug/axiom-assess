import Link from "@/components/Link";
import { manages } from "@/lib/access";
import { deskChoices } from "@/lib/desks/desks";
import { requireMover } from "@/lib/people/guard";
import { AddItem, ItemList, type ItemsQuery } from "@/components/Items";
import { Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assets" };

/** Every item of every desk, for whoever looks after everyone. */
export default async function Assets({ searchParams: s }: { searchParams: ItemsQuery }) {
  const { viewer, user } = await requireMover("ASSETS", "SEE");
  const desks = await deskChoices(), kinds = desks.some((d) => d.kinds.length);
  return (
    <>
      <PageHeader title="Assets" subtitle="What the company gives people to work with, and who has it." actions={<><Link href="/console/desks" className="btn-ghost">Desks</Link>{kinds && <><Link href="/api/export/assets" className="btn-ghost">Download</Link><Link href="/console/assets/import" className="btn-outline">Import</Link><Link href="/console/assets?do=add" scroll={false} className="btn-primary">Add an item</Link></>}</>} />
      {!kinds ? <Empty title="Set up a desk first" body="A desk, such as IT or Admin, looks after kinds of item: laptops, phones, access cards." action={<Link href="/console/desks" className="btn-primary">Set up desks</Link>} /> : (
        <>
          {s.do === "add" && manages(user, "ASSETS") && <AddItem viewer={viewer} desks={desks} from="console" base="/console/assets" />}
          <ItemList viewer={viewer} s={s} desks={desks} base="/console/assets" item="/console/assets" />
        </>
      )}
    </>
  );
}
