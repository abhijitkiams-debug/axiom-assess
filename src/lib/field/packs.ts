/**
 * The audit pack (field-hiring FR-B6, AC-6, DESIGN-PART-B section 8): who of a lender, a state or alone has every paper, and one download with a folder
 * for each. Only accepted papers go out. It is saved with its log line in one step, before the first byte.
 */
import { Readable } from "node:stream";
import { Prisma } from "@prisma/client";
import JSZip from "jszip";
import { isHiringAdmin, isId } from "../access";
import { companyId, prisma, runAs } from "../db";
import { inScope, viewerFor, type Viewer } from "../people/access";
import { peopleWrite, Refused, type Tx } from "../people/changes";
import type { Day } from "../people/fields";
import { openBytes } from "../secrets";
import { writeBook } from "../sheets";
import { noAadhaar } from "./identity";
import { codeOf } from "./mandates";
import { owes, paperSetup } from "./paper-list";
import { sealedFor, type Who } from "./papers";
import { fieldOn } from "./reach";
import { LAST_OFFER } from "./stage";

type Db = Tx | typeof prisma;
export type Pick = { lenderId: string } | { stateId: string } | { applicationId: string };
/** As the page writes it: "lender:…", "state:…" or "person:…". */
export function pickFrom(s: string): Pick | null {
  const [, kind, id] = /^(lender|state|person):(.{1,64})$/.exec(s) ?? [];
  return kind === "lender" ? { lenderId: id } : kind === "state" ? { stateId: id } : kind === "person" ? { applicationId: id } : null;
}
/** What one download holds at most; a person is never split over two. */
const PART = 150_000_000, LAPSED = " (expired)";
const CHANGED = "The papers in this pack have changed since, or somebody in it is no longer yours to see. Please make a new one.";

type File = { paperId: string; askId: string; sha256: string; size: number };
export type Ready = { applicationId: string; name: string; employee: string; number: number; lender: string; city: string; state: string; /** Empty: complete. */ missing: string[]; expires: { name: string; on: Day }[]; files: File[] };
type Total = { people: number; files: number; bytes: number; parts: number };

/** HR with employees to look after, while papers are on; null to everyone else. */
async function maker(u: Who): Promise<Viewer | null> {
  if (!isHiringAdmin(u) || !(await fieldOn()) || !(await paperSetup()).on) return null;
  const v = await viewerFor(u);
  return v.scope === null ? null : v;
}

/** Who fits, with what they have. `hidden`: how many more there are that the reader may not see. */
async function people(v: Viewer, where: Prisma.Sql, db: Db): Promise<{ people: Ready[]; hidden: number }> {
  const { list } = await paperSetup(db);
  type Row = Omit<Ready, "missing" | "expires" | "files"> & { kind: string; verification: boolean; dra: boolean; entityId: string | null; locationId: string | null; employeeId: string; papers: (File & { expiresOn: Day | null })[] };
  const rows = await db.$queryRaw<Row[]>`
    SELECT a."id" AS "applicationId", t."name", t."number" AS employee, t."id" AS "employeeId", t."entityId", t."locationId", m."number", m."kind", m."verification", l."name" AS lender, c."name" AS city, s."name" AS state,
      EXISTS (SELECT 1 FROM "FieldDetail" g WHERE g."applicationId" = a."id" AND g."dra" = 'CERTIFIED') AS dra,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('paperId', x."id", 'askId', x."askId", 'sha256', x."sha256", 'size', x."size", 'expiresOn', x."expiresOn")) FROM "Paper" x WHERE x."applicationId" = a."id" AND x."state" = 'ACCEPTED'), '[]') AS papers
    FROM "Mandate" m JOIN "Opening" p ON p."id" = m."openingId" JOIN "Application" a ON a."openingId" = p."id" AND a."sameAsId" IS NULL ${LAST_OFFER}
      JOIN employees_as_of(${v.today}::date) t ON t."id" = f."employeeId" JOIN "FieldItem" l ON l."id" = m."lenderId" JOIN "FieldItem" c ON c."id" = m."cityId" JOIN "FieldItem" s ON s."id" = c."parentId"
    WHERE f."state" = 'JOINED' AND (f."lastDay" IS NULL OR f."lastDay" >= ${v.today}::date) AND t."status" IN ('active', 'notice') AND ${where} ORDER BY t."name", a."id"`;
  const seen = rows.filter((r) => inScope(v.scope, r) && !v.selves.includes(r.employeeId));
  return {
    hidden: rows.length - seen.length,
    people: seen.map(({ kind, verification, dra, entityId: _e, locationId: _l, employeeId: _i, papers, ...r }) => {
      const has = (askId: string) => papers.find((x) => x.askId === askId), order = list.filter((q) => q.when !== "OFF" && has(q.id));
      return {
        ...r, files: order.map((q) => { const { expiresOn: _, ...f } = has(q.id)!; return f; }),
        expires: order.flatMap((q) => { const on = has(q.id)!.expiresOn; return on ? [{ name: q.name, on }] : []; }),
        missing: owes(list, { kind, dra, verification }).flatMap((q) => { const x = has(q.id); return !x ? [q.name] : x.expiresOn && x.expiresOn < v.today ? [q.name + LAPSED] : []; }),
      };
    }),
  };
}
const pickedBy = (p: Pick) => {
  const [column, id] = "lenderId" in p ? [Prisma.sql`m."lenderId"`, p.lenderId] : "stateId" in p ? [Prisma.sql`c."parentId"`, p.stateId] : [Prisma.sql`a."id"`, p.applicationId];
  return isId(id) ? Prisma.sql`${column} = ${id}` : Prisma.sql`false`;
};
/** Each file with the download it is in. */
function inParts(of: Ready[]): (File & { applicationId: string; part: number })[] {
  let part = 1, full = 0;
  return of.flatMap((p) => {
    const size = p.files.reduce((n, f) => n + f.size, 0);
    if (full && full + size > PART) { part++; full = 0; }
    full += size;
    return p.files.map((f) => ({ ...f, applicationId: p.applicationId, part }));
  });
}
const totalOf = (of: Ready[]): Total => { const files = inParts(of); return { people: of.length, files: files.length, bytes: files.reduce((n, f) => n + f.size, 0), parts: files.at(-1)?.part ?? 0 }; };

export type Look = { people: Ready[]; hidden: number; complete: Total; all: Total };
/** Before anything is made: who would be in it. */
export async function lookAt(u: Who, p: Pick): Promise<Look | null> {
  const v = await maker(u);
  if (!v) return null;
  const found = await people(v, pickedBy(p), prisma);
  return { ...found, complete: totalOf(found.people.filter((x) => !x.missing.length)), all: totalOf(found.people) };
}

type Picked = { by: Pick; onlyComplete: boolean; /** As it stood then, so the list says what the pack holds. */ people: { applicationId: string; missing: string[] }[] };
/** `id` comes with the page, so a second press finds the first one's pack. */
export async function makePack(u: Who, id: string, by: Pick, x: { forWhom: string; onlyComplete: boolean }): Promise<string> {
  const v = await maker(u), forWhom = x.forWhom.trim().replace(/\s+/g, " ");
  if (!v || !isId(id)) throw new Refused("Not found. Reload the page.");
  if (!forWhom || forWhom.length > 200) throw new Refused("Say who it is for, in up to 200 characters.");
  noAadhaar(forWhom);
  return peopleWrite(async (tx) => {
    const there = await tx.pack.findUnique({ where: { id }, select: { byId: true } });
    if (there?.byId === u.id) return id;
    const { people: found } = await people(v, pickedBy(by), tx), of = found.filter((p) => !x.onlyComplete || !p.missing.length), files = inParts(of).map(({ part, applicationId, paperId, sha256, size }) => ({ part, applicationId, paperId, sha256, size }));
    if (there || !files.length) throw new Refused(x.onlyComplete ? "Nobody here is complete yet." : "Nobody here has an accepted paper yet.");
    const picked: Picked = { by, onlyComplete: x.onlyComplete, people: of.map(({ applicationId, missing }) => ({ applicationId, missing })) }, parts = files.at(-1)!.part;
    await tx.pack.create({ data: { id, forWhom, picked, files, parts, byId: u.id }, select: { id: true } });
    await tx.auditLog.create({ data: { actorId: u.id, action: "field.pack.make", entity: "pack", entityId: id, meta: { forWhom, by, onlyComplete: x.onlyComplete, people: of.length, files: files.length, parts } } });
    return id;
  });
}

/** A name that is safe in every file system, in any script. */
const plain = (s: string) => s.replace(/[\\/:*?"<>|\p{C}]/gu, " ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 100) || "File";
/** The same name a second time gets a number. */
const once = (used: Set<string>, name: string, ext = "") => { let n = name + ext; for (let i = 2; used.has(n.toLowerCase()); i++) n = `${name} (${i})${ext}`; used.add(n.toLowerCase()); return n; };

/** One download, logged first. Only its maker gets it, and only while every paper in it is as it was. Null to everyone else. */
export async function sendPart(u: Who, id: string, part: number): Promise<ReadableStream<Uint8Array> | null> {
  const v = await maker(u), pack = v && isId(id) ? await prisma.pack.findUnique({ where: { id } }) : null;
  if (!v || !pack || pack.byId !== u.id || !Number.isInteger(part) || part < 1 || part > pack.parts) return null;
  const files = pack.files as (Omit<File, "askId"> & { applicationId: string; part: number })[], then = (pack.picked as Picked).people;
  const now = new Map((await people(v, Prisma.sql`a."id" = ANY(${then.map((p) => p.applicationId)})`, prisma)).people.map((p) => [p.applicationId, p]));
  const lapsed = (p: Picked["people"][number]) => now.get(p.applicationId)!.missing.some((m) => m.endsWith(LAPSED) && !p.missing.includes(m)); // the list would still say it is there
  if (then.some((p) => !now.has(p.applicationId) || lapsed(p)) || files.some((f) => !now.get(f.applicationId)!.files.some((x) => x.paperId === f.paperId && x.sha256 === f.sha256))) throw new Refused(CHANGED);
  const names = new Map((await prisma.paper.findMany({ where: { id: { in: files.map((f) => f.paperId) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const zip = new JSZip(), folders = new Set<string>(), company = companyId();
  zip.file("List.xlsx", await writeBook([{
    name: "People", columns: ["Employee number", "Name", "Mandate", "Lender", "City", "State", "Complete", "Missing", "Expires", "Papers in the pack", "In part"],
    rows: then.map(({ applicationId, missing }) => {
      const p = now.get(applicationId)!, mine = files.filter((f) => f.applicationId === applicationId);
      return [p.employee, p.name, codeOf(p.number), p.lender, p.city, p.state, missing.length ? "No" : "Yes", missing.join(", "), p.expires.map((e) => `${e.name}: ${e.on}`).join(", "), mine.length, mine[0]?.part ?? ""];
    }),
  }]));
  for (const { applicationId } of then) {
    const mine = files.filter((f) => f.applicationId === applicationId && f.part === part), p = now.get(applicationId)!, used = new Set<string>();
    if (!mine.length) continue;
    const folder = once(folders, plain(`${p.employee} ${p.name}`));
    for (const f of mine) {
      const [, name, ext] = /^(.*)(\.[a-z]+)$/.exec(names.get(f.paperId)!)!;
      // Read when its turn comes, one after another, so the whole pack is never in memory. One that can't be opened breaks the download off.
      zip.file(`${folder}/${once(used, plain(name), ext)}`, Readable.from((async function* () { yield await runAs(company, () => paperBytes(f.paperId)); })(), { objectMode: false }));
    }
  }
  await prisma.auditLog.create({ data: { actorId: u.id, action: "field.pack.download", entity: "pack", entityId: id, meta: { part } } });
  return Readable.toWeb(new Readable().wrap(zip.generateNodeStream({ compression: "STORE", streamFiles: false }))) as ReadableStream<Uint8Array>;
}
async function paperBytes(id: string): Promise<Buffer> {
  const { data } = await prisma.paper.findUniqueOrThrow({ where: { id }, select: { data: true } });
  return Buffer.from(openBytes(data!, sealedFor(id)));
}

export type Made = { id: string; what: string; forWhom: string; at: Date; by: string | null; mine: boolean; onlyComplete: boolean; people: number; files: number; parts: number };
/** The packs the reader made; a Company Admin sees everyone's. The last hundred. */
export async function packsOf(u: Who): Promise<Made[] | null> {
  if (!(await maker(u))) return null;
  type Row = { id: string; forWhom: string; at: Date; byId: string; parts: number; pick: Pick; onlyComplete: boolean; people: number; files: number };
  // Counted there: a large pack names thousands of files.
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT k."id", k."forWhom", k."at", k."byId", k."parts", k."picked"->'by' AS pick, (k."picked"->>'onlyComplete')::boolean AS "onlyComplete", jsonb_array_length(k."picked"->'people') AS people, jsonb_array_length(k."files") AS files
    FROM "Pack" k WHERE ${u.role === "SUPER_ADMIN" ? Prisma.sql`true` : Prisma.sql`k."byId" = ${u.id}`} ORDER BY k."at" DESC LIMIT 100`;
  const picks = rows.map((r) => r.pick), ids = picks.flatMap((p) => Object.values(p) as string[]);
  const [items, apps, users] = await Promise.all([
    prisma.fieldItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }), prisma.application.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: rows.map((r) => r.byId) } }, select: { id: true, name: true } }),
  ]);
  const name = new Map([...items, ...apps, ...users].map((x) => [x.id, x.name]));
  return rows.map(({ pick, byId, ...r }) => ({ ...r, what: name.get(Object.values(pick)[0]) ?? "Someone who was deleted", by: name.get(byId) ?? null, mine: byId === u.id }));
}
