/** The dashboard as a sheet (hr-home FR-B8): what the page shows this reader, from the same functions. Logged before it is handed over. */
import { prisma } from "../db";
import type { Viewer } from "../people/access";
import { writeBook } from "../sheets";
import { figuresFor, funnel, monthsTo, type FunnelQuery } from "./figures";
import { homeFor, howLate } from "./lines";

const FAILED = "Couldn’t load this";

export async function homeBook(v: Viewer, x: FunnelQuery): Promise<Buffer> {
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "home.export", entity: "home", meta: { ...x } } });
  const [lines, figures, steps] = await Promise.all([homeFor(v, x), figuresFor(v, x), funnel(x).catch((e) => { console.error("[home] a figure failed", "funnel", e instanceof Error ? e.name : ""); return null; })]), months = monthsTo(v.today);
  return writeBook([
    {
      name: "Open items", columns: ["Section", "Waiting for", "What", "About", "Who has it", "Its date", "Date", "Late"],
      rows: lines.flatMap(({ line, rows }) => {
        const said = (what: string) => [line.section, line.one, what, "", "", "", "", ""], hidden = rows?.filter((r) => r.private).length; // a file goes further than the page: no private question in it
        if (!rows) return [said(FAILED)];
        return [...rows.filter((r) => !r.private).map((r) => [line.section, line.one, r.what, r.detail ?? "", r.who ?? "", r.word, r.since, howLate(r)]), ...(hidden ? [said(`${hidden} private, not in this file`)] : [])];
      }),
    },
    {
      name: "Figures", columns: ["Group", "Figure", "Now", ...months, "How it is worked out"],
      rows: figures.map((f) => ("failed" in f ? [f.group, f.label, FAILED, ...months.map(() => ""), ""] : [f.group, `${f.label}${f.unit && ` (${f.unit})`}`, f.value, ...f.months.map((m) => m.value ?? ""), f.how])),
    },
    { name: "Hiring funnel", columns: ["Step", "People"], rows: steps?.map((s) => [s.label, s.total]) ?? [[FAILED, ""]] },
  ]);
}
