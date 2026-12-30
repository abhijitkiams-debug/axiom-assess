import Link from "next/link";
import { PLACES, type Places } from "@/lib/home/lines";
import { structureChoices } from "@/lib/people/access";
import { Field } from "./ui";

const KIND = { entity: "LEGAL_ENTITY", location: "LOCATION", department: "DEPARTMENT" } as const;
/** An address with these, without the empty ones. */
export const withQuery = (path: string, q: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v ? [[k, v]] : []))).toString();
  return s ? `${path}?${s}` : path;
};

/** The three places a dashboard page can be narrowed to. `keep`: what else its address holds. */
export default async function HomeFilters({ path, f, keep = {} }: { path: string; f: Places; keep?: Record<string, string | undefined> }) {
  const choices = await structureChoices(), any = Object.values(f).some(Boolean);
  return (
    <form className="mb-6">
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        {(Object.keys(PLACES) as (keyof Places)[]).map((k) => (
          <div key={k} className="min-w-0 sm:w-52">
            <Field label={PLACES[k]}><select key={f[k] ?? ""} name={k} className="input" defaultValue={f[k] ?? ""}><option value="">All</option>{(choices[KIND[k]] ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Field>
          </div>
        ))}
        <span className="flex gap-2"><button className="btn-dark">Show</button>{any && <Link href={withQuery(path, keep)} className="btn-ghost">Clear</Link>}</span>
      </div>
      {any && <p className="mt-3 text-sm text-ink-500">Interviews of campus drives have no place, so they’re left out.</p>}
    </form>
  );
}
