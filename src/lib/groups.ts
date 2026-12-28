// Pure helpers for college/branch/batch groups. No DB access. "Branch" is stored as `department`.
export const NOT_SET = "__none__";

const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const uniqueInOrder = (vs: string[]) => {
  const seen = new Set<string>();
  return vs.map((v) => v.trim()).filter((v) => v && !seen.has(v.toLowerCase()) && !!seen.add(v.toLowerCase()));
};
const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function mergeValues(...lists: ReadonlyArray<ReadonlyArray<string | null | undefined>>): string[] {
  const seen = new Map<string, string>();
  for (const v of lists.flat()) {
    const t = (v ?? "").trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()].sort(cmp);
}

export function canonical(value: string, existing: readonly string[]): string {
  const t = value.trim();
  return existing.find((e) => eq(e, t)) ?? t;
}

export type CollegeGroups = { id: string; name: string; code: string; branches: string[]; batches: string[] };
export type GroupRow = { collegeId: string; department: string; batch: string };

export function expandGroups(colleges: CollegeGroups[], branches: string[], batches: string[]) {
  const bs = uniqueInOrder(branches);
  const ts = uniqueInOrder(batches);
  const has = (v: string, key: "branches" | "batches") => colleges.some((c) => c[key].some((h) => eq(h, v)));
  const unknownBranches = bs.filter((v) => !has(v, "branches"));
  const unknownBatches = ts.filter((v) => !has(v, "batches"));
  const rows: GroupRow[] = [];
  const skipped: string[] = [];
  for (const c of colleges) {
    const pick = (chosen: string[], have: string[], unknown: string[]) => {
      if (!chosen.length) return [""];
      const out: string[] = [];
      for (const v of chosen) {
        const m = have.find((h) => eq(h, v));
        if (m) out.push(m);
        else if (!unknown.includes(v)) skipped.push(`${c.code} has no ${v}`);
      }
      return out;
    };
    const ds = pick(bs, c.branches, unknownBranches);
    const batchPicks = pick(ts, c.batches, unknownBatches);
    for (const department of ds) for (const batch of batchPicks) rows.push({ collegeId: c.id, department, batch });
  }
  return { rows, skipped, unknown: [...unknownBranches, ...unknownBatches] };
}

const same = (a: GroupRow, b: GroupRow) => a.collegeId === b.collegeId && a.department === b.department && a.batch === b.batch;
export function removedGroups(old: GroupRow[], next: GroupRow[]): GroupRow[] {
  return old.filter((o) => !next.some((n) => same(o, n)));
}

export type GroupFilter = { collegeId?: string; batch?: string | null; department?: string | null; jobRole?: string };

type Param = string | string[] | null | undefined;
/** A repeated query param (`?batch=a&batch=b`) arrives as an array; the first value wins (BR-005: never an error). */
export const firstParam = (v: Param) => (Array.isArray(v) ? v[0] : v) ?? undefined;

export function parseGroupFilter(
  q: { college?: Param; batch?: Param; dept?: Param; role?: Param },
  forcedCollegeId?: string,
): GroupFilter {
  const one = (p: Param) => {
    const v = firstParam(p)?.trim();
    return !v ? undefined : v === NOT_SET ? null : v;
  };
  const jobRole = firstParam(q.role)?.trim(); // hiring-drives Part 1
  return {
    collegeId: forcedCollegeId ?? (firstParam(q.college) || undefined),
    batch: one(q.batch),
    department: one(q.dept),
    ...(jobRole && { jobRole }),
  };
}

/** Equal ignoring case. Prisma sends this as ILIKE, where an unescaped _ or % matches other people's values. */
export const sameText = (v: string) => ({ equals: v.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });

/** Branch/batch match a candidate without case (option lists are de-duplicated that way); college is exact. */
export function candidateWhere(f: GroupFilter): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  const and: unknown[] = [];
  for (const k of ["collegeId", "batch", "department"] as const) {
    const v = f[k];
    if (v === null) and.push({ OR: [{ [k]: null }, { [k]: "" }] });
    else if (v !== undefined) where[k] = k === "collegeId" ? v : sameText(v);
  }
  if (and.length) where.AND = and;
  if (f.jobRole) where.jobRoles = { some: { roleId: f.jobRole } };
  return where;
}

export function groupFileName(title: string, parts: (string | undefined)[]): string {
  const base = [title, ...parts.filter((p): p is string => p !== undefined)]
    .join("-").replace(/[^A-Za-z0-9._-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 120).replace(/-$/, "");
  return `${base || "export"}.xlsx`;
}
