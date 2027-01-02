/**
 * Company policies (run-the-day FR-A1 to FR-A6): writing, publishing, reading and accepting them. A published version never changes; the
 * database holds that. Whose a policy is and by when is worked out in due.ts, from the record as it is today. Leave policies are something else.
 */
import { randomUUID, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { isId } from "../access";
import { prisma } from "../db";
import type { Checked, FileType } from "../offers/files";
import { samePerson } from "../password";
import { findPerson, mayManage, peopleWhere, type Person, type Viewer } from "../people/access";
import { peopleWrite, Refused, Stale, type Tx } from "../people/changes";
import { ended, isDay, toDay, type Day, type Past } from "../people/fields";
import { membersOf, readRules } from "../people/groups";
import { ResumeTextError } from "../resume";
import { extractTextIsolated } from "../resume-extract";
import { openBytes, sealBytes } from "../secrets";
import { writeBook, type Sheet } from "../sheets";
import { isUniqueViolation } from "../students";
import { groupFrom, named, whole } from "../time/setup";
import { timelines, type Timeline, type Whose } from "../time/timeline";
import { currentVersion, standing, type Standing } from "./due";

const MAX_TEXT = 100_000, MAX_WORDS = 500_000;
const sealFor = (versionId: string) => `policy:${versionId}`;
const gone = () => new Refused("That policy was not found. Reload the page.");
const log = (tx: Tx | typeof prisma, v: Viewer, what: string, policyId: string, meta: Prisma.InputJsonObject = {}) =>
  tx.auditLog.create({ data: { actorId: v.userId, action: `policy.${what}`, entity: "policy", entityId: policyId, meta } });
const like = (s: string) => ({ contains: s.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });

/** Policies reach the whole company, so only whoever looks after everyone writes them (BR-2). */
export const mayPublish = (v: Viewer) => v.scope === "all";
const publisher = (v: Viewer) => { if (!mayPublish(v)) throw gone(); };

/* ------------------------------ Writing and publishing ------------------------------ */

export type Details = { name: string; groupId: string | null };
export type DraftInput = { body: string; startsOn: Day; mustAccept: boolean; days: number; again: boolean; reviewOn: Day | null };

async function details(tx: Tx, id: string | null, x: Details) {
  const name = named(x.name);
  const same = await tx.companyPolicy.findFirst({ where: { name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" }, ...(id && { id: { not: id } }) }, select: { id: true } });
  if (same) throw new Refused("There is already a policy with this name.");
  return { name, groupId: await groupFrom(tx, x.groupId) };
}

/** The draft of a new policy, or of the next version of one. `file`: an uploaded PDF, or the one the draft has. Returns the policy. */
export async function saveDraft(v: Viewer, id: string | null, about: Details | null, x: DraftInput & { file?: Checked | "keep" }): Promise<string> {
  publisher(v);
  for (const d of [x.startsOn, x.reviewOn]) if (d !== null && !isDay(d)) throw new Refused("Enter a real date.");
  if (x.startsOn < v.today) throw new Refused("It can start today or later.");
  if (x.reviewOn && x.reviewOn <= x.startsOn) throw new Refused("The date to look at it again has to be after it starts.");
  whole(x.days, 1, 365, "Give people 1 to 365 days.");
  const f = x.file === "keep" ? null : x.file;
  // A scanned PDF has no words. It is found by its name only, and the page says so.
  const read = f ? await extractTextIsolated(f.bytes.slice(), "pdf", undefined, MAX_WORDS).catch((e) => { if (e instanceof ResumeTextError) return ""; throw e; }) : x.body;
  const body = read.replace(/\r\n?/g, "\n").replaceAll("\0", "").trim();
  if (!x.file && (!body || body.length > MAX_TEXT)) throw new Refused("Write the policy, up to 100,000 characters, or upload it as a PDF.");
  const versionId = randomUUID();
  return peopleWrite(async (tx) => {
    if (!id && !about) throw gone();
    const policy = id ? await tx.companyPolicy.findUnique({ where: { id }, select: { id: true } }) : await tx.companyPolicy.create({ data: await details(tx, null, about!), select: { id: true } });
    if (!policy) throw gone();
    const last = await tx.policyVersion.findFirst({ where: { policyId: policy.id }, orderBy: { number: "desc" }, select: { id: true, number: true, publishedAt: true, fileName: true } });
    const was = last && !last.publishedAt ? last : null, key = was?.id ?? versionId;
    if (x.file === "keep" && !was?.fileName) throw new Refused("Choose the PDF.");
    const data = {
      startsOn: new Date(x.startsOn), mustAccept: x.mustAccept, days: x.days, again: x.again, reviewOn: x.reviewOn && new Date(x.reviewOn),
      ...(x.file !== "keep" && { body, sha256: f?.sha256 ?? createHash("sha256").update(body).digest("hex"), fileName: f?.name ?? null, size: f?.size ?? null, data: f ? new Uint8Array(sealBytes(f.bytes, sealFor(key))) : null }),
    };
    if (was) await tx.policyVersion.update({ where: { id: was.id }, data, select: { id: true } });
    else await tx.policyVersion.create({ data: { ...data, body, sha256: data.sha256!, id: key, policyId: policy.id, number: (last?.number ?? 0) + 1, createdById: v.userId }, select: { id: true } });
    await log(tx, v, "draft", policy.id, { version: was?.number ?? (last?.number ?? 0) + 1 });
    return policy.id;
  });
}

/** Its name and who it is for. That counts at once, also for what is published. */
export const saveDetails = (v: Viewer, id: string, x: Details): Promise<void> => peopleWrite(async (tx) => {
  publisher(v);
  const was = await tx.companyPolicy.findUnique({ where: { id }, select: { name: true, groupId: true, retired: true, past: true } });
  if (!was) throw gone();
  const to = await details(tx, id, x);
  await tx.companyPolicy.update({ where: { id }, data: { ...to, ...(to.groupId !== was.groupId && { past: pastOf(was, v.today) }) }, select: { id: true } });
  await log(tx, v, "edit", id, { from: { name: was.name, groupId: was.groupId }, to });
});
const pastOf = ({ groupId, retired, past }: Whose & { past: Prisma.JsonValue }, today: Day) => ended<Whose>(past as Past<Whose>, { groupId, retired }, today);

/** `seen`: when the draft on the page was last saved, so that nobody publishes a text they haven't read. */
export async function publish(v: Viewer, draftId: string, seen: string): Promise<{ reaches: number }> {
  publisher(v);
  const group = await peopleWrite(async (tx) => {
    const x = isId(draftId) ? await tx.policyVersion.findUnique({ where: { id: draftId }, select: { policyId: true, number: true, publishedAt: true, updatedAt: true, startsOn: true, sha256: true, policy: { select: { retired: true, group: { select: { rules: true } } } } } }) : null;
    if (!x || x.publishedAt) throw new Refused("That draft is published or gone. Reload the page.");
    if (x.updatedAt.toISOString() !== seen) throw new Stale("This draft has changed since you opened it. Reload the page and read it again.");
    if (x.policy.retired) throw new Refused("This policy is retired. Bring it back first.");
    if (toDay(x.startsOn) < v.today) throw new Refused("Its start date has passed. Change it to today or later.");
    await tx.policyVersion.update({ where: { id: draftId }, data: { publishedAt: new Date(), publishedById: v.userId }, select: { id: true } });
    await log(tx, v, "publish", x.policyId, { version: x.number, sha256: x.sha256 });
    return x.policy.group;
  });
  return { reaches: (await membersOf(v, readRules(group?.rules))).total };
}

/** A policy that was never published goes with its draft. */
export const discardDraft = (v: Viewer, id: string): Promise<void> => peopleWrite(async (tx) => {
  publisher(v);
  if (!(await tx.policyVersion.deleteMany({ where: { policyId: id, publishedAt: null } })).count) throw gone();
  await tx.companyPolicy.deleteMany({ where: { id, versions: { none: {} } } });
  await log(tx, v, "discard", id);
});

/** Retired: nobody is asked any more, and what was accepted stays. Brought back, the days start again. */
export const retirePolicy = (v: Viewer, id: string, retired: boolean): Promise<void> => peopleWrite(async (tx) => {
  publisher(v);
  const was = await tx.companyPolicy.findUnique({ where: { id }, select: { groupId: true, retired: true, past: true } });
  if (!was || was.retired === retired) throw gone();
  await tx.companyPolicy.update({ where: { id }, data: { retired, past: pastOf(was, v.today) }, select: { id: true } });
  await log(tx, v, retired ? "retire" : "restore", id);
});

/** For HR: every policy, or one. `versions` are the published ones, `now` the one that counts today or else the next. Drafts only for who writes them. */
export async function policyList(v: Viewer, id?: string) {
  if (!v.scope || (id !== undefined && !isId(id))) return [];
  const rows = await prisma.companyPolicy.findMany({
    where: { id, ...(!mayPublish(v) && { versions: { some: { publishedAt: { not: null } } } }) }, orderBy: [{ retired: "asc" }, { name: "asc" }],
    select: { id: true, name: true, retired: true, group: { select: { id: true, name: true } }, versions: { orderBy: { number: "asc" }, select: { id: true, number: true, startsOn: true, mustAccept: true, days: true, again: true, reviewOn: true, fileName: true, publishedAt: true, updatedAt: true } } },
  });
  return rows.map(({ versions, ...p }) => {
    const all = versions.map((x) => ({ ...x, n: x.number, startsOn: toDay(x.startsOn), reviewOn: x.reviewOn && toDay(x.reviewOn) })), out = all.filter((x) => x.publishedAt);
    return { ...p, versions: out, now: currentVersion(out, v.today) ?? out.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn) || b.n - a.n)[0] ?? null, draft: (mayPublish(v) && all.find((x) => !x.publishedAt)) || null };
  });
}

/* ------------------------------ Whose, and by when ------------------------------ */

type Accepted = { id: string; versionId: string; number: number; on: Day; way: string };
/** `counts`: the last acceptance of this time here, the one `is` goes by. */
type Mine = { policy: Loaded["policies"][number]; is: Standing; accepted: Accepted[]; counts: Accepted | null };
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

/** Everything that decides, for these people or everyone. Never the texts or files. Null: nothing is published. */
async function load(ids: string[] | null, today: Day, policyId?: string) {
  const policies = (await prisma.companyPolicy.findMany({
    where: { ...(policyId && { id: policyId }), versions: { some: { publishedAt: { not: null } } } }, orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, groupId: true, retired: true, past: true,
      versions: { where: { publishedAt: { not: null } }, orderBy: { number: "asc" }, select: { id: true, number: true, startsOn: true, mustAccept: true, days: true, again: true, reviewOn: true, fileName: true } },
    },
  })).map((p) => ({ ...p, past: p.past as Past<Whose>, versions: p.versions.map((x) => ({ ...x, n: x.number, startsOn: toDay(x.startsOn) })) }));
  if (!policies.length) return null;
  const who = ids && { employeeId: { in: ids } };
  const [{ people }, leave, yes] = await Promise.all([
    timelines(prisma, ids, today, { rostersFrom: today }),
    // Whole stretches, weekends and all: a day off in the middle of a long leave is no day to read a policy.
    prisma.leaveRequest.findMany({ where: { ...who, state: "APPROVED", NOT: { AND: [{ fromDay: { equals: prisma.leaveRequest.fields.toDay } }, { OR: [{ fromHalf: true }, { toHalf: true }] }] } }, select: { employeeId: true, fromDay: true, toDay: true } }),
    prisma.policyAcceptance.findMany({ where: { ...who, ...(policyId && { version: { policyId } }) }, orderBy: { acceptedOn: "asc" }, select: { id: true, employeeId: true, versionId: true, acceptedOn: true, way: true, period: { select: { joinedOn: true } } } }),
  ]);
  return { policies, people, leave: Map.groupBy(leave, (l) => l.employeeId), yes: Map.groupBy(yes, (a) => a.employeeId) };
}

function of(l: Loaded, p: Timeline, today: Day): Mine[] {
  const away = (l.leave.get(p.id) ?? []).map((x) => [toDay(x.fromDay), toDay(x.toDay)]);
  const onLeave = (d: Day) => away.some(([from, to]) => from <= d && d <= to);
  const yes = Map.groupBy(l.yes.get(p.id) ?? [], (a) => a.versionId);
  return l.policies.map((policy) => {
    const all = policy.versions.flatMap((x) => (yes.get(x.id) ?? []).map((a) => ({ id: a.id, versionId: x.id, number: x.number, on: toDay(a.acceptedOn), way: a.way, now: toDay(a.period.joinedOn) === p.joinedOn })));
    return { policy, is: standing({ versions: policy.versions, since: p.theirsSince(policy, today), onLeave, accepted: all.filter((a) => a.now) }, today), accepted: all, counts: all.findLast((a) => a.now) ?? null };
  });
}

/* ------------------------------ For the person ------------------------------ */

/** `versionId`: the one to read. `applies` false: no longer theirs, and here because they accepted it. */
export type MyPolicy = { id: string; name: string; versionId: string; number: number; pdf: boolean; applies: boolean; state: Standing["state"]; due: Day | null; accepted: Accepted[] };

async function own(v: Pick<Viewer, "employeeId" | "today">, policyId?: string): Promise<MyPolicy[]> {
  const l = v.employeeId ? await load([v.employeeId], v.today, policyId) : null, me = l?.people.get(v.employeeId!);
  return !l || !me ? [] : of(l, me, v.today).flatMap(({ policy, is, accepted }) => {
    const shown = policy.versions.find((x) => x.id === (is.version ?? accepted.at(-1)?.versionId));
    return shown ? [{ id: policy.id, name: policy.name, versionId: shown.id, number: shown.number, pdf: !!shown.fileName, applies: is.applies, state: is.state, due: is.due, accepted }] : [];
  });
}

/** Those that apply to the person, and those they once accepted; with `words`, those that hold every one of them. */
export async function policiesFor(v: Viewer, words = ""): Promise<MyPolicy[]> {
  const all = await own(v), each = words.trim().split(/\s+/).filter(Boolean).slice(0, 10);
  if (!each.length || !all.length) return all;
  const found = await prisma.policyVersion.findMany({ where: { id: { in: all.map((p) => p.versionId) }, AND: each.map((w) => ({ OR: [{ body: like(w) }, { policy: { name: like(w) } }] })) }, select: { id: true } });
  return all.filter((p) => found.some((f) => f.id === p.versionId));
}

/** Words that say nothing about a subject. Those of three letters or fewer are left out anyway. */
const SMALL = new Set("about after again also been before could does from have here how into just know like more much need should some tell than that their them then there they this want were what when where which will with would your".split(" "));
/** The policies that apply to someone and hold most words of what they are about to ask, three at most (FR-C2). */
export async function policiesAbout(v: Viewer, subject: string): Promise<{ id: string; name: string }[]> {
  const each = [...new Set(subject.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => w.length > 3 && !SMALL.has(w)).slice(0, 8);
  const all = each.length ? (await own(v)).filter((p) => p.applies) : [];
  if (!all.length) return [];
  const found = await prisma.$queryRaw<{ id: string }[]>`SELECT p."id" FROM "PolicyVersion" x JOIN "CompanyPolicy" p ON p."id" = x."policyId" JOIN unnest(${each}) w ON x."body" ILIKE '%' || w || '%' OR p."name" ILIKE '%' || w || '%'
    WHERE x."id" = ANY(${all.map((p) => p.versionId)}) GROUP BY p."id" ORDER BY count(*) DESC, p."name" LIMIT 3`;
  return found.map((f) => ({ id: f.id, name: all.find((p) => p.id === f.id)!.name }));
}

export const isOpen = (p: Pick<MyPolicy, "state">) => p.state === "waiting" || p.state === "late";
export const toAccept = async (v: Pick<Viewer, "employeeId" | "today">): Promise<number> => (await own(v)).filter(isOpen).length;

/** The text as it was published, or null: a person reads what applies to them and what they accepted, HR every published one, a publisher drafts too. */
export async function readPolicy(v: Viewer, id: string, versionId?: string) {
  if (!isId(id) || (versionId !== undefined && !isId(versionId))) return null;
  const mine = (await own(v, id)).at(0);
  let at = versionId ?? mine?.versionId;
  if (!at && v.scope) {
    const all = await prisma.policyVersion.findMany({ where: { policyId: id, publishedAt: { not: null } }, orderBy: { number: "asc" }, select: { id: true, number: true, startsOn: true, mustAccept: true, days: true, again: true } });
    at = (currentVersion(all.map((x) => ({ ...x, n: x.number, startsOn: toDay(x.startsOn) })), v.today) ?? all.at(-1))?.id;
  }
  const x = at ? await prisma.policyVersion.findFirst({ where: { id: at, policyId: id }, select: { id: true, number: true, body: true, fileName: true, size: true, startsOn: true, publishedAt: true, policy: { select: { name: true } } } }) : null;
  if (!x || !mayRead(v, x, mine)) return null;
  return { id, name: x.policy.name, versionId: x.id, number: x.number, body: x.body, fileName: x.fileName, size: x.size, startsOn: toDay(x.startsOn), published: !!x.publishedAt, mine: mine ?? null };
}
const mayRead = (v: Viewer, x: { id: string; publishedAt: Date | null }, mine: MyPolicy | undefined) =>
  mayPublish(v) || (!!v.scope && !!x.publishedAt) || (!!mine && (mine.versionId === x.id || mine.accepted.some((a) => a.versionId === x.id)));

/** The PDF, logged before it is handed over; null to anyone it isn't for. */
export async function openPolicyFile(v: Viewer, versionId: string) {
  const x = isId(versionId) ? await prisma.policyVersion.findUnique({ where: { id: versionId }, select: { id: true, policyId: true, publishedAt: true, fileName: true, number: true } }) : null;
  if (!x?.fileName || !mayRead(v, x, (await own(v, x.policyId))[0])) return null;
  const { data } = await prisma.policyVersion.findUniqueOrThrow({ where: { id: versionId }, select: { data: true } });
  const bytes = openBytes(data!, sealFor(versionId));
  await log(prisma, v, "open", x.policyId, { version: x.number });
  return { bytes, type: "pdf" as const, name: x.fileName };
}

/** The person's own act, with their own password, for the version they had open (BR-1, D3). */
export async function accept(v: Viewer, versionId: string, password: string): Promise<void> {
  const x = isId(versionId) ? await prisma.policyVersion.findUnique({ where: { id: versionId }, select: { policyId: true, number: true, sha256: true, publishedAt: true } }) : null;
  const mine = x?.publishedAt ? (await own(v, x.policyId))[0] : undefined;
  if (!x || !mine?.applies || x.number > mine.number) throw gone();
  if (mine.versionId !== versionId) throw new Stale("A newer version is out. Read that one, then accept it.");
  if (mine.state === "accepted") return;
  if (mine.state === "none") throw new Refused("This policy doesn't have to be accepted.");
  await samePerson(v.userId, password, "accept");
  await keep(v, "accept", { ...x, id: versionId }, v.employeeId!, { acceptedOn: new Date(v.today), way: "SIGNED_IN" });
}

type Way = Omit<Prisma.PolicyAcceptanceUncheckedCreateInput, "versionId" | "employeeId" | "periodId" | "sha256">;
async function keep(v: Viewer, what: string, x: { id: string; policyId: string; number: number; sha256: string }, employeeId: string, way: Way) {
  try {
    await prisma.$transaction(async (tx) => {
      const period = await tx.employmentPeriod.findFirstOrThrow({ where: { employeeId, joinedOn: { lte: new Date(v.today) } }, orderBy: { joinedOn: "desc" }, select: { id: true } });
      await tx.policyAcceptance.create({ data: { ...way, versionId: x.id, employeeId, periodId: period.id, sha256: x.sha256 }, select: { id: true } });
      await log(tx, v, what, x.policyId, { version: x.number, employeeId });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // pressed twice: the first one counts
  }
}

/* ------------------------------ Who has accepted ------------------------------ */

export type AcceptRow = {
  employeeId: string; number: string; name: string; signIn: boolean; policyId: string; policy: string; versionId: string; version: number;
  state: Exclude<Standing["state"], "none">; due: Day | null; on: Day | null; way: string | null; acceptanceId: string | null; joinedSince: boolean;
  yesTo: number | null; // the version they accepted: an earlier one when that still counts
  manage: boolean; // this viewer may record and open their paper copy
};

/** One row for each person and policy they have to accept, among those the viewer looks after or who report to them; never the viewer's own. */
export async function acceptances(v: Viewer, policyId?: string): Promise<AcceptRow[]> {
  if ((!v.scope && !v.reports.length) || (policyId !== undefined && !isId(policyId))) return [];
  const who = await prisma.$queryRaw<Person[]>`
    SELECT t.* FROM employees_as_of(${v.today}::date) t WHERE ${peopleWhere(v)} AND t."status" IN ('active', 'notice') AND t."id" IS DISTINCT FROM ${v.employeeId} ORDER BY t."name", t."id"`;
  const l = who.length ? await load(v.scope === "all" ? null : who.map((p) => p.id), v.today, policyId) : null;
  if (!l) return [];
  return who.flatMap((p) => {
    const line = l.people.get(p.id);
    return !line ? [] : of(l, line, v.today).flatMap(({ policy, is, counts }) => {
      const now = policy.versions.find((x) => x.id === is.version), yes = is.state === "accepted" ? counts : null;
      return !now || is.state === "none" ? [] : [{
        employeeId: p.id, number: p.number, name: p.name, signIn: p.userId !== null, policyId: policy.id, policy: policy.name, versionId: now.id, version: now.number,
        state: is.state, due: is.due, on: yes?.on ?? null, way: yes?.way ?? null, acceptanceId: yes?.id ?? null, yesTo: yes?.number ?? null, manage: mayManage(v, p), joinedSince: line.joinedOn > now.startsOn,
      }];
    });
  });
}

export type YesRow = { id: string; employeeId: string; number: string; name: string; left: boolean; policy: string; version: number; on: Day; way: string };

/** Every acceptance there ever was, of the people this HR user looks after: the proof, also once it no longer counts or they have left (BR-5). */
export async function everyYes(v: Viewer, policyId?: string): Promise<YesRow[]> {
  if (!v.scope || (policyId !== undefined && !isId(policyId))) return [];
  const one = policyId ? Prisma.sql`AND x."policyId" = ${policyId}` : Prisma.empty;
  return prisma.$queryRaw<YesRow[]>`
    SELECT a."id", t."id" AS "employeeId", t."number", t."name", t."status" = 'left' AS "left", c."name" AS "policy", x."number" AS "version", a."acceptedOn"::text AS "on", a."way"
    FROM "PolicyAcceptance" a JOIN employees_as_of(${v.today}::date) t ON t."id" = a."employeeId" JOIN "PolicyVersion" x ON x."id" = a."versionId" JOIN "CompanyPolicy" c ON c."id" = x."policyId"
    WHERE ${peopleWhere(v, "full")} ${one} ORDER BY t."name", t."id", c."name", x."number", a."acceptedOn"`;
}

/** A copy signed on paper, for someone who can't sign in (D4). HR's act, with its scan, and never for themself (BR-1). */
export async function recordPaper(v: Viewer, employeeId: string, versionId: string, on: Day, scan: Checked): Promise<void> {
  const x = isId(versionId) ? await prisma.policyVersion.findUnique({ where: { id: versionId }, select: { id: true, policyId: true, number: true, sha256: true, publishedAt: true, startsOn: true } }) : null;
  const p = await findPerson(v, employeeId, "full");
  if (!x?.publishedAt || !p || !mayManage(v, p)) throw new Refused("That person or policy was not found. Reload the page.");
  const l = await load([p.id], v.today, x.policyId), line = l?.people.get(p.id), is = l && line && of(l, line, v.today)[0].is;
  if (!is?.applies) throw new Refused("This policy isn't theirs today.");
  if (is.version !== x.id) throw new Stale("A newer version is out. They have to sign that one.");
  if (is.state === "accepted") throw new Refused("They have already accepted it.");
  if (is.state === "none") throw new Refused("This policy doesn't have to be accepted.");
  if (!isDay(on) || on > v.today) throw new Refused("Enter the day they signed: today or earlier.");
  if (on < toDay(x.startsOn) || on < line!.joinedOn) throw new Refused("That is before this version started, or before they joined.");
  const id = randomUUID();
  await keep(v, "paper", x, p.id, { id, acceptedOn: new Date(on), way: "PAPER", recordedById: v.userId, fileName: scan.name, fileType: scan.type, data: new Uint8Array(sealBytes(scan.bytes, paperSeal(id))) });
}
const paperSeal = (id: string) => `policy-paper:${id}`;

/** The scan, for the person and HR who look after them; logged before it is handed over. */
export async function openPaper(v: Viewer, id: string) {
  const a = isId(id) ? await prisma.policyAcceptance.findUnique({ where: { id }, select: { employeeId: true, fileName: true, fileType: true, version: { select: { policyId: true } } } }) : null;
  if (!a?.fileName) return null;
  const p = a.employeeId === v.employeeId ? null : await findPerson(v, a.employeeId, "full");
  if (a.employeeId !== v.employeeId && !(p && mayManage(v, p))) return null;
  const { data } = await prisma.policyAcceptance.findUniqueOrThrow({ where: { id }, select: { data: true } });
  const bytes = openBytes(data!, paperSeal(id));
  await log(prisma, v, "paper.open", a.version.policyId, { employeeId: a.employeeId });
  return { bytes, type: a.fileType as FileType, name: a.fileName };
}

export const ACCEPT_LABEL = { accepted: "Accepted", waiting: "Waiting", late: "Late" } as const;
const how = (way: string | null) => (way === "PAPER" ? "On paper" : way ? "Signed in" : "");
/** Where everyone stands today, and every acceptance there ever was. */
export async function policiesBook(v: Viewer, policyId?: string): Promise<Buffer> {
  const [rows, yes] = [await acceptances(v, policyId), await everyYes(v, policyId)];
  const sheets: Sheet[] = [{
    name: "Policies", columns: ["Employee number", "Name", "Policy", "Version", "State", "Due", "Version accepted", "Accepted on", "How", "Joined since", "Can sign in"],
    rows: rows.map((r) => [r.number, r.name, r.policy, r.version, ACCEPT_LABEL[r.state], r.due ?? "", r.yesTo ?? "", r.on ?? "", how(r.way), r.joinedSince ? "Yes" : "", r.signIn ? "Yes" : "No"]),
  }, {
    name: "Every acceptance", columns: ["Employee number", "Name", "Policy", "Version accepted", "Accepted on", "How", "Has left"],
    rows: yes.map((r) => [r.number, r.name, r.policy, r.version, r.on, how(r.way), r.left ? "Yes" : ""]),
  }];
  await prisma.auditLog.create({ data: { actorId: v.userId, action: "policy.export", entity: "policy", entityId: policyId ?? null, meta: { rows: rows.length, acceptances: yes.length } } });
  return writeBook(sheets);
}
