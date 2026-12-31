import Link from "next/link";
import { STAGE_NAME, type Stage } from "@/lib/field/stage";
import { withQuery } from "./HomeFilters";

/** One figure of field hiring, which opens its list. Inside a <dl>. */
export const FigureLink = ({ label, n, list }: { label: string; n: number; list: string }) => (
  <div>
    <dt className="text-sm text-ink-600">{label}</dt>
    <dd className="font-display text-2xl font-semibold tabular-nums text-ink-900">{n ? <Link href={withQuery("/console/mandates/figures", { list })} className="hover:underline">{n.toLocaleString("en-IN")}<span className="sr-only">, {label.toLowerCase()}. Open the list</span></Link> : 0}</dd>
  </div>
);

/** How many people stand where, in open mandates: on the dashboard and the figures page. */
const StageCounts = ({ stages }: { stages: { stage: Stage; n: number }[] }) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">{stages.map((s) => <FigureLink key={s.stage} label={STAGE_NAME[s.stage]} n={s.n} list={`stage:${s.stage}`} />)}</dl>
);
export default StageCounts;
