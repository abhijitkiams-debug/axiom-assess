import Link from "@/components/Link";
import { keepItem, moveItem } from "@/app/my/desk-actions";
import { CONDITIONS, isSelf, listItems, SHOWS, type Item, type Show } from "@/lib/desks/assets";
import { STATES, STEPS, type AssetState, type Step } from "@/lib/desks/line";
import { prisma } from "@/lib/db";
import { managerChoices, PAGE, type Viewer } from "@/lib/people/access";
import { showDay } from "@/lib/people/fields";
import { ActionForm, Submit } from "./forms";
import { ManagerList } from "./EmployeeFields";
import ItemFields from "./ItemFields";
import Opened from "./Opened";
import { Badge, Card, cx, Empty, Facts, Field, PageHeader, Pager, pageOf } from "./ui";

/* Items, for a desk under My desk and for all desks under Assets. The same lists and forms; lib/desks decides whose items they are. */

const CELL = "max-md:block max-md:!border-0 max-md:!py-0.5"; // as on the Employees page
const TONE = { STOCK: "gray", WITH: "green", NOT_RECEIVED: "red", REPAIR: "amber", LOST: "red", RETIRED: "gray" } as const satisfies Record<AssetState, string>;
export type ItemsQuery = Partial<Record<"q" | "show" | "desk" | "page" | "do", string>>;
const LINK = "font-semibold text-brand-700 hover:underline";

/** What the desk still has to look at, in a word. */
function Attention({ i }: { i: { state: AssetState; step: Step; late: boolean; holder: { lastDay: string | null } | null } }) {
  return (
    <>
      {i.step === "DAMAGED" && <Badge tone="amber">Said to be damaged</Badge>}
      {i.state === "WITH" && i.step === "GIVEN" && <Badge tone={i.late ? "red" : "gray"}>{i.late ? "No answer yet" : "Not confirmed yet"}</Badge>}
      {i.holder?.lastDay && <Badge tone="amber">Last day {showDay(i.holder.lastDay)}</Badge>}
    </>
  );
}

/** `desks`: the ones to choose between. `base`: this page; an item is at `item` and its id. */
export async function ItemList({ viewer, s, desks, base, item }: { viewer: Viewer; s: ItemsQuery; desks: { id: string; name: string }[]; base: string; item: string }) {
  const q = typeof s.q === "string" ? s.q.slice(0, 120) : "", show = (Object.hasOwn(SHOWS, s.show ?? "") ? s.show : "all") as Show, page = pageOf(s.page), desk = desks.find((d) => d.id === s.desk)?.id;
  const { rows, total, counts } = await listItems(viewer, { q, show, page, deskId: desk });
  const link = (n: number) => `${base}?${new URLSearchParams({ ...(q && { q }), show, ...(desk && { desk }), page: String(n) })}`;
  return (
    <>
      <form role="search" className="mb-6 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-56"><span className="label">Search</span><input key={q} name="q" type="search" defaultValue={q} className="input" placeholder="Tag, detail, name or number" maxLength={120} /></label>
        <label className="max-sm:basis-full"><span className="label">Show</span><select key={show} name="show" className="input" defaultValue={show}>{(Object.keys(SHOWS) as Show[]).map((k) => <option key={k} value={k}>{SHOWS[k]} ({counts[k].toLocaleString("en-IN")})</option>)}</select></label>
        {desks.length > 1 && <label className="max-sm:basis-full"><span className="label">Desk</span><select key={desk} name="desk" className="input" defaultValue={desk ?? ""}><option value="">All</option>{desks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
        <button className="btn-dark">Show</button>
      </form>
      {rows.length === 0 ? (q || show !== "all" || desk
        ? <Empty title="Nothing matches" action={<Link href={base} className="btn-outline">Show all</Link>} />
        : <Empty title="No items yet" body="Add the first one, such as a laptop or an access card." />) : (
        <Card pad={false}>
          <table className="table block md:table">
            <thead className="sr-only md:not-sr-only md:table-header-group"><tr><th scope="col">Item</th><th scope="col">Who has it</th><th scope="col">Location</th><th scope="col">State</th></tr></thead>
            <tbody className="block divide-y divide-ink-100 md:table-row-group md:divide-y-0">
              {rows.map((i) => (
                <tr key={i.id} className="block px-1 py-2.5 md:table-row md:p-0">
                  <td className={CELL}><Link href={`${item}/${i.id}`} className="break-words font-semibold hover:underline">{i.tag}</Link><div className="break-words text-xs text-ink-500">{i.kind}{desks.length > 1 && `, ${i.desk}`}</div></td>
                  <td className={cx(CELL, !i.holder && "max-md:!hidden")}>{i.holder ? <><span className="break-words">{i.holder.name}</span><div className="break-words text-xs text-ink-500">{[i.holder.number, i.holder.location].filter(Boolean).join(" · ")}</div></> : "—"}</td>
                  <td className={cx(CELL, "break-words", !i.location && "max-md:!hidden")}>{i.location ?? "—"}</td>
                  <td className={CELL}><span className="flex flex-wrap gap-1"><Badge tone={TONE[i.state]}>{STATES[i.state]}</Badge><Attention i={i} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Pager page={page} total={total} size={PAGE} link={link} />
    </>
  );
}

const places = () => prisma.orgItem.findMany({ where: { kind: "LOCATION", retiredOn: null }, orderBy: { name: "asc" }, select: { id: true, name: true } });
const kindsAt = async (deskIds: string[]) => (await prisma.assetKind.findMany({ where: { deskId: { in: deskIds } }, orderBy: { name: "asc" }, select: { id: true, name: true, details: true, desk: { select: { name: true } } } })).map((k) => ({ id: k.id, name: k.name, desk: k.desk.name, details: k.details as { id: string; name: string }[] }));

export async function AddItem({ viewer, desks, from, base }: { viewer: Viewer; desks: { id: string }[]; from: "my" | "console"; base: string }) {
  const [kinds, all] = await Promise.all([kindsAt(desks.map((d) => d.id)), places()]);
  return (
    <Opened>
      <Card title="Add an item" action={<Link href={base} scroll={false} className="btn-ghost btn-sm">Cancel</Link>} className="mb-6">
        {!kinds.length ? <p className="text-sm text-ink-700">There are no kinds of item yet. {from === "console" ? <Link href="/console/desks" className={LINK}>Add one to a desk</Link> : "Ask HR to add one to your desk."}</p> : (
          <ActionForm action={keepItem}><input type="hidden" name="from" value={from} /><ItemFields kinds={kinds} places={all} today={viewer.today} /><div className="mt-5"><Submit>Add item</Submit></div></ActionForm>
        )}
      </Card>
    </Opened>
  );
}

/** What can be done with it now, and how it is said. line.ts holds the rules. */
const DO: Record<string, { step: Step; label: string; note?: "Note (optional)" | "What happened" }> = {
  give: { step: "GIVEN", label: "Give to someone", note: "Note (optional)" }, back: { step: "RETURNED", label: "Take back", note: "Note (optional)" }, keep: { step: "KEPT", label: "Leave it with them", note: "Note (optional)" },
  lost: { step: "LOST", label: "Lost", note: "What happened" }, found: { step: "FOUND", label: "Found", note: "Note (optional)" }, repair: { step: "REPAIR", label: "Send to repair", note: "Note (optional)" },
  repaired: { step: "REPAIRED", label: "Back from repair", note: "Note (optional)" }, retire: { step: "RETIRED", label: "Retire", note: "Note (optional)" },
};
const CAN: Record<AssetState, (keyof typeof DO)[]> = { STOCK: ["give", "repair", "retire"], WITH: ["back", "lost"], NOT_RECEIVED: ["back", "lost"], REPAIR: ["repaired", "retire"], LOST: ["found", "retire"], RETIRED: [] };

export async function ItemPage({ viewer, item: i, s, from, back }: { viewer: Viewer; item: Item; s: { do?: string; saved?: string }; from: "my" | "console"; back: { href: string; label: string } }) {
  const base = `${back.href}${from === "my" ? "/items" : ""}/${i.id}`, own = !!i.holder && isSelf(viewer, i.holder.id), can = [...(i.step === "DAMAGED" ? ["keep"] : []), ...CAN[i.state]].filter((k) => !own || k === "lost"), doing = can.includes(s.do ?? "") ? DO[s.do!] : null;
  const last = i.line.at(-1)!, cancel = <Link href={base} scroll={false} className="btn-ghost btn-sm">Cancel</Link>;
  const hidden = <><input type="hidden" name="id" value={i.id} /><input type="hidden" name="from" value={from} /></>;
  const note = last.note && last.step !== "ADDED" ? last.note : null;
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3 break-words">{i.tag}<Badge tone={TONE[i.state]} className="font-sans leading-4 tracking-normal">{STATES[i.state]}</Badge></span>} subtitle={`${i.kind}, ${i.desk}`}
        actions={<><Link href={back.href} className="btn-ghost">{back.label}</Link><Link href={`${base}?do=edit`} scroll={false} className="btn-outline">Edit</Link>{can.map((k, n) => <Link key={k} href={`${base}?do=${k}`} scroll={false} className={n || own ? "btn-outline" : "btn-primary"}>{DO[k].label}</Link>)}</>} />
      {s.saved && !s.do && <p role="status" className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved.</p>}
      {s.do === "edit" && (
        <Opened key="edit"><Card title="Edit item" action={cancel} className="mb-6">
          <ActionForm action={keepItem}>{hidden}<ItemFields kinds={[]} places={await placesWith(i)} today={viewer.today} value={i} /><div className="mt-5"><Submit>Save</Submit></div></ActionForm>
        </Card></Opened>
      )}
      {doing && (
        <Opened key={s.do}><Card title={doing.label} action={cancel} className="mb-6">
          <ActionForm action={moveItem}>
            {hidden}<input type="hidden" name="seq" value={i.seq} /><input type="hidden" name="step" value={doing.step} />
            <div className="grid gap-4 sm:grid-cols-2">
              {doing.step === "GIVEN" && <><ManagerList people={await managerChoices(viewer)} /><Field label="Who gets it"><input name="person" list="managers" className="input" placeholder="Type a name or number" autoComplete="off" required /></Field></>}
              {doing.step === "RETURNED" && <Field label="Condition"><select name="condition" className="input" defaultValue="" required><option value="">Choose</option>{Object.entries(CONDITIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>}
              <Field label="On"><input name="on" type="date" className="input" min={last.on} max={viewer.today} defaultValue={viewer.today} required /></Field>
              <Field label={doing.note!}><input name="note" className="input" maxLength={500} autoComplete="off" required={doing.step === "LOST"} /></Field>
            </div>
            {doing.step === "GIVEN" && <p className="mt-3 text-sm text-ink-500">They are asked to confirm that they have it.</p>}
            {doing.step === "RETIRED" && <p className="mt-3 text-sm text-ink-500">It can’t be given out again. Its history stays.</p>}
            <div className="mt-5"><Submit confirm={doing.step === "RETIRED" ? `Retire ${i.tag}? This can’t be taken back.` : undefined}>{doing.label}</Submit></div>
          </ActionForm>
        </Card></Opened>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {i.holder && (
            <Card title={i.state === "LOST" ? "Who had it" : i.state === "NOT_RECEIVED" ? "Who should have it" : "Who has it"}>
              <div className="mb-4 flex flex-wrap gap-1 empty:hidden"><Attention i={i} /></div>
              <Facts rows={[["Name", i.holder.name], ["Number", i.holder.number], ["Job", i.holder.job], ["Location", i.holder.location], ["Work email", i.holder.email]]} />
              {note && <p className="mt-4 break-words text-sm text-ink-700">{STEPS[last.step]}: “{note}”</p>}
              {own && <p className="mt-4 text-sm text-ink-500">This is with you, so someone else on the desk, or HR, takes it back.</p>}
            </Card>
          )}
          <Card title="Item"><Facts rows={[["Tag", i.tag], ["Kind", i.kind], ...i.details.map((d): [string, string] => [d.name, d.value]), ["Location", i.location]]} /></Card>
        </div>
        <Card title="History">
          <ol className="space-y-4">
            {i.line.toReversed().map((e) => (
              <li key={e.seq} className="text-sm">
                <p className="break-words font-medium text-ink-900">{STEPS[e.step]}{e.step === "GIVEN" && e.holder && ` to ${e.holder}`}{e.condition && `: ${CONDITIONS[e.condition].toLowerCase()}`}</p>
                {e.note && <p className="break-words text-ink-700">“{e.note}”</p>}
                <p className="mt-0.5 text-xs text-ink-500">{showDay(e.on)} · {e.by ?? "Someone who is gone"}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
/** A location that is no longer used stays on the item that has it. */
const placesWith = async (i: Item) => { const all = await places(); return i.locationId && !all.some((p) => p.id === i.locationId) ? [...all, { id: i.locationId, name: i.location ?? "" }] : all; };
