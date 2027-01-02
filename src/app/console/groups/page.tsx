import Link from "next/link";
import { prisma } from "@/lib/db";
import { FIELD_LABEL, TYPE_LABEL } from "@/lib/people/fields";
import { membersOf, readRules, RULES, type Rules } from "@/lib/people/groups";
import { requireStructure } from "@/lib/people/guard";
import GroupForm from "@/components/GroupForm";
import { ActionButton } from "@/components/forms";
import { Card, Empty, PageHeader } from "@/components/ui";
import { removePeopleGroup } from "../employee-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Groups" };

export default async function Groups({ searchParams: s }: { searchParams: { edit?: string; saved?: string } }) {
  const { viewer } = await requireStructure();
  const [saved, items] = await Promise.all([
    prisma.peopleGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, rules: true } }),
    prisma.orgItem.findMany({ orderBy: { name: "asc" }, select: { id: true, kind: true, name: true, retiredOn: true } }),
  ]);
  const groups: { id: string; name: string; rules: Rules; total: number }[] = [];
  for (const g of saved) { // one at a time, so a company with many groups does not take every database connection
    const rules = readRules(g.rules);
    groups.push({ id: g.id, name: g.name, rules, total: (await membersOf(viewer, rules)).total });
  }
  const editing = groups.find((g) => g.id === s.edit);
  const types = Object.entries(TYPE_LABEL).map(([id, name]) => ({ id, name }));
  const name = new Map([...items, ...types].map((i) => [i.id, i.name]));
  const choices = RULES.map((k): [keyof Rules, { id: string; name: string }[]] => [
    k, k === "EMPLOYMENT_TYPE" ? types : items.filter((i) => i.kind === k && (!i.retiredOn || editing?.rules[k]?.includes(i.id))).map((i) => ({ id: i.id, name: i.name })),
  ]);
  const said = (r: Rules) => RULES.filter((k) => r[k]).map((k) => `${FIELD_LABEL[k]}: ${r[k]!.map((id) => name.get(id) ?? "no longer there").join(" or ")}`).join(" · ") || "Everyone";
  return (
    <>
      <PageHeader title="Groups" subtitle={`People who belong together because of where they work. When someone moves, their groups follow.${viewer.scope === "all" ? "" : " You see the members you look after."}`} />
      {s.saved && !editing && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
        <Card title={editing ? `Edit ${editing.name}` : "Add a group"} className={editing ? "xl:order-last" : "order-last"}><GroupForm key={editing?.id ?? "new"} group={editing} choices={choices} /></Card>
        {groups.length === 0 ? <Empty title="No groups yet" body="Add the first one, such as everyone in one department at one location." /> : (
          <Card pad={false}>
            <ul className="divide-y divide-ink-100">
              {groups.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 basis-56"><span className="block break-words font-semibold">{g.name}</span><span className="break-words text-ink-500">{said(g.rules)}</span></span>
                  <span className="tabular-nums text-ink-700">{g.total.toLocaleString("en-IN")} {g.total === 1 ? "person" : "people"}</span>
                  <span className="flex gap-1">
                    <Link href={`/console/groups?edit=${g.id}`} className="btn-ghost btn-sm">Edit<span className="sr-only"> {g.name}</span></Link>
                    <ActionButton action={removePeopleGroup.bind(null, g.id)} confirm={`Delete the group ${g.name}? The people in it are not affected.`}>Delete<span className="sr-only"> {g.name}</span></ActionButton>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
