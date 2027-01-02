"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HIRING_ROLES, isId } from "@/lib/access";
import { mayRunDrive } from "@/lib/access-server";
import { audit, requireAccess, requireRole } from "@/lib/auth";
import { tick } from "@/lib/modules";
import { collegesIn, sightOf, testsIn } from "@/lib/sight";
import { isUniqueViolation } from "@/lib/students";
import { advances, DECISION_LABEL, decisionsFor, unready, type Decision } from "@/lib/drives";
import { finished, loadBoard } from "@/lib/drives-server";
import { LIVE } from "@/lib/offers/terms";
import { UNTOUCHED } from "@/lib/plan/drafts";
import { decideInOpening } from "@/lib/openings/deciding";
import { holdOpening } from "@/lib/openings/openings";
import { whyNotYours } from "@/lib/openings/referrals";
import { companyToday } from "@/lib/people/access";
import { Refused } from "@/lib/people/changes";
import { staysMoved } from "@/lib/plan/pause";
import { PLAN } from "@/lib/plan/rules";
import type { ActionResult } from "./actions";

// hiring-drives Parts 2-3: Super Admin and HR run drives; College Admins only read (pages).

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** A company-made role too, so each action asks mayRunDrive before it says or changes anything. */
const hiring = () => requireRole(...HIRING_ROLES, "STAFF");
const refresh = (driveId: string) => { revalidatePath("/console/drives"); revalidatePath(`/console/drives/${driveId}`); };
const LATER_ROUND_ASSIGNED = "Tests in round 2 or later are for shortlisted candidates only, so they can't be assigned to organisations. Remove its organisations first, or pick another test.";

const OF_A_JOB = "This drive belongs to a job. Change it under Openings."; // it runs from the first person moved in

async function hasAssignments(assessmentId: string) {
  return (await prisma.assessmentAssignment.count({ where: { assessmentId } })) > 0;
}

export async function createDrive(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await requireAccess("CAMPUS", "MANAGE", ...HIRING_ROLES);
  const title = str(f, "title");
  const roleId = str(f, "roleId");
  const colleges = [...new Set(f.getAll("colleges").map(String).filter(isId))];
  if (title.length < 2 || title.length > 120) return { error: "Enter a title of 2–120 characters." };
  if (!isId(roleId) || !(await prisma.jobRole.findFirst({ where: { id: roleId, active: true } }))) return { error: "Choose a role." };
  if (!colleges.length || (await prisma.college.count({ where: { AND: [{ id: { in: colleges } }, collegesIn(sightOf(u))] } })) !== colleges.length) return { error: "Choose at least one organisation." };
  const d = await prisma.drive.create({ data: { title, roleId, createdById: u.id, colleges: { create: colleges.map((collegeId) => ({ collegeId })) } } });
  await audit(u.id, "create", "drive", d.id, { roleId, colleges: colleges.length });
  revalidatePath("/console/drives");
  redirect(`/console/drives/${d.id}`);
}

export async function updateDrive(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await hiring();
  const id = str(f, "id");
  const title = str(f, "title");
  const colleges = [...new Set(f.getAll("colleges").map(String).filter(isId))];
  const drive = isId(id) ? await prisma.drive.findUnique({ where: { id }, select: { opening: { select: { id: true } } } }) : null;
  if (!drive || !(await mayRunDrive(u, id))) return { error: "Drive not found." };
  if (drive.opening) return { error: OF_A_JOB };
  if (title.length < 2 || title.length > 120) return { error: "Enter a title of 2–120 characters." };
  if (!colleges.length || (await prisma.college.count({ where: { AND: [{ id: { in: colleges } }, collegesIn(sightOf(u))] } })) !== colleges.length) return { error: "Choose at least one organisation." };
  // Removing a college keeps its students' history (their decisions stay); it only stops new round-1 entries.
  await prisma.$transaction([
    prisma.drive.update({ where: { id }, data: { title } }),
    prisma.driveCollege.deleteMany({ where: { driveId: id, collegeId: { notIn: colleges } } }),
    prisma.driveCollege.createMany({ data: colleges.map((collegeId) => ({ driveId: id, collegeId })), skipDuplicates: true }),
  ]);
  await audit(u.id, "update", "drive", id, { colleges: colleges.length });
  refresh(id);
  return { ok: true, message: "Drive saved." };
}

export async function setDriveStatus(id: string, status: "DRAFT" | "RUNNING" | "CLOSED"): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(id) || !["DRAFT", "RUNNING", "CLOSED"].includes(status)) return { error: "That didn’t work. Reload the page and try again." };
  const d = await prisma.drive.findUnique({ where: { id }, include: { opening: { select: { id: true } }, rounds: { include: { assessment: { select: { published: true, archived: true } } } } } });
  if (!d || !(await mayRunDrive(u, id))) return { error: "Drive not found." };
  if (d.opening) return { error: OF_A_JOB };
  if (status === "RUNNING") {
    if (!d.rounds.length) return { error: "Add at least one round first." };
    const bad = unready(d.rounds);
    if (bad) return { error: `Round ${bad.order} (${bad.title}) needs a published, not archived test before the drive can run.` };
  }
  await prisma.drive.update({ where: { id }, data: { status } });
  await audit(u.id, "status", "drive", id, { status });
  refresh(id);
  return { ok: true };
}

export async function addRound(_: ActionResult, f: FormData): Promise<ActionResult> {
  const u = await hiring();
  const driveId = str(f, "driveId");
  const kind = str(f, "kind") === "INTERVIEW" ? "INTERVIEW" : "TEST";
  const assessmentId = kind === "TEST" ? str(f, "assessmentId") : "";
  let title = str(f, "title");
  if (!isId(driveId)) return { error: "Drive not found." };
  const d = await prisma.drive.findUnique({ where: { id: driveId }, include: { rounds: { select: { order: true } } } });
  if (!d || !(await mayRunDrive(u, driveId))) return { error: "Drive not found." };
  // One more round would undo everyone's Selected (offer-and-join BR-5).
  if (await prisma.offer.count({ where: { driveId, state: { in: LIVE } } })) return { error: "People selected in this drive have an offer, so it can't get another round." };
  const order = d.rounds.reduce((m, r) => Math.max(m, r.order), 0) + 1;
  if (kind === "TEST") {
    const a = isId(assessmentId) ? await prisma.assessment.findFirst({ where: { AND: [{ id: assessmentId }, testsIn(sightOf(u))] }, select: { title: true, published: true, archived: true } }) : null;
    if (!a || a.archived) return { error: "Choose a test." };
    if (d.status === "RUNNING" && !a.published) return { error: "This drive is running; publish the test before adding it." };
    if (order > 1 && (await hasAssignments(assessmentId))) return { error: LATER_ROUND_ASSIGNED };
    title ||= a.title;
  }
  title ||= "Interview";
  if (title.length > 120) return { error: "Keep the round title to 120 characters or fewer." };
  try {
    const r = await prisma.driveRound.create({ data: { driveId, order, title, kind, assessmentId: assessmentId || null } });
    await audit(u.id, "round.add", "drive", driveId, { roundId: r.id, kind, order });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "That test is already a round of this drive, or someone added a round at the same time. Reload and try again." };
    throw e;
  }
  refresh(driveId);
  return { ok: true, message: `Round ${order} added.` };
}

/** A round can move or go only while nobody has a decision or a finished attempt in it (spec §6a). */
async function roundLocked(r: { id: string; assessmentId: string | null }) {
  if (await prisma.roundDecision.count({ where: { roundId: r.id } })) return true;
  return !!r.assessmentId && (await prisma.attempt.count({ where: { assessmentId: r.assessmentId, status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] } } })) > 0;
}

export async function moveRound(roundId: string, dir: "up" | "down"): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(roundId)) return { error: "Round not found." };
  const r = await prisma.driveRound.findUnique({ where: { id: roundId } });
  if (!r || !(await mayRunDrive(u, r.driveId))) return { error: "Round not found." };
  const other = await prisma.driveRound.findUnique({ where: { driveId_order: { driveId: r.driveId, order: dir === "up" ? r.order - 1 : r.order + 1 } } });
  if (!other) return { error: "This round can’t move any further that way." };
  if ((await roundLocked(r)) || (await roundLocked(other))) return { error: "Rounds with decisions or finished tests can't be moved." };
  // The round that moves to the later position must be drive-only if it is a test.
  const later = r.order < other.order ? r : other;
  if (later.kind === "TEST" && later.assessmentId && (await hasAssignments(later.assessmentId))) return { error: LATER_ROUND_ASSIGNED };
  await prisma.$transaction([
    prisma.driveRound.update({ where: { id: r.id }, data: { order: -1 } }),
    prisma.driveRound.update({ where: { id: other.id }, data: { order: r.order } }),
    prisma.driveRound.update({ where: { id: r.id }, data: { order: other.order } }),
  ]);
  await audit(u.id, "round.move", "drive", r.driveId, { roundId, dir });
  refresh(r.driveId);
  return { ok: true };
}

export async function removeRound(roundId: string): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(roundId)) return { error: "Round not found." };
  const r = await prisma.driveRound.findUnique({ where: { id: roundId } });
  if (!r || !(await mayRunDrive(u, r.driveId))) return { error: "Round not found." };
  if (await roundLocked(r)) return { error: "This round has decisions or finished tests, so it can't be removed." };
  const later = await prisma.driveRound.findMany({ where: { driveId: r.driveId, order: { gt: r.order } }, orderBy: { order: "asc" } });
  // Orders stay contiguous (1..n). A later test that becomes round 1 may keep college assignments; nothing moves later.
  await prisma.$transaction([prisma.driveRound.delete({ where: { id: r.id } }), ...later.map((x) => prisma.driveRound.update({ where: { id: x.id }, data: { order: x.order - 1 } }))]);
  await audit(u.id, "round.remove", "drive", r.driveId, { roundId });
  refresh(r.driveId);
  return { ok: true };
}

const decideSchema = z.object({
  roundId: z.string().max(64),
  userIds: z.array(z.string().max(64)).min(1, "Select at least one candidate.").max(5000),
  decision: z.enum(["SHORTLISTED", "NOT_SHORTLISTED", "PASS", "FAIL", "PENDING"]),
  note: z.string().max(1000).optional(),
  reason: z.string().max(20).optional(), // for an opening, when someone stops
});

/** Shortlist / Not shortlisted (test rounds) or Pass / Fail (interviews), single or bulk. PENDING clears the decision. */
export async function decideRound(input: unknown): Promise<ActionResult> {
  const u = await hiring();
  const p = decideSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "That didn’t work. Reload the page and try again." };
  const { roundId, userIds, decision, note, reason } = p.data;
  const round = await prisma.driveRound.findUnique({ where: { id: roundId }, select: { driveId: true, drive: { select: { opening: { select: { id: true } } } } } });
  if (!round || !(await mayRunDrive(u, round.driveId, false))) return { error: "Round not found." };
  const b = await loadBoard(round.driveId, sightOf(u)); // whoever they don't reach isn't on it, and is skipped below
  if (!b) return { error: "Drive not found." };
  const i = b.rounds.findIndex((r) => r.id === roundId);
  const r = b.rounds[i];
  if (decision !== "PENDING" && !decisionsFor(r.kind).includes(decision as Decision)) return { error: "That decision doesn't fit this round." };
  const next = b.rounds[i + 1];
  const byId = new Map(b.students.map((s) => [s.userId, s]));
  const ok: string[] = [];
  // Someone with a live offer from this drive stays Selected (offer-and-join BR-5), unless it is a draft of the plan's that HR hasn't touched.
  const offered = new Set(next || advances(decision as Decision) ? [] : (await prisma.offer.findMany({ where: { driveId: round.driveId, state: { in: LIVE }, NOT: UNTOUCHED }, select: { candidateId: true } })).map((o) => o.candidateId));
  // HR may put their own name to what the plan decided, also later on: that is how a changed result stops holding someone (hiring-plan FR-A5).
  const plans = new Set(!advances(decision as Decision) ? [] : (await prisma.roundDecision.findMany({ where: { roundId, userId: { in: userIds }, decision: decision as Decision, decidedById: PLAN }, select: { userId: true } })).map((x) => x.userId));
  const skipped = { notInRound: 0, didNotTake: 0, startedNext: 0, offered: 0 };
  for (const id of new Set(userIds)) {
    const s = byId.get(id);
    if (!s || !s.cells[i]?.admitted) { skipped.notInRound++; continue; }
    if (r.kind === "TEST" && decision === "SHORTLISTED" && !finished(s.cells[i].status)) { skipped.didNotTake++; continue; }
    // Locked once the student has a decision in the next round or has started its test.
    if (next && !plans.has(id) && (s.cells[i + 1]?.decision || (next.kind === "TEST" && s.cells[i + 1]?.status))) { skipped.startedNext++; continue; }
    if (offered.has(id)) { skipped.offered++; continue; }
    ok.push(id);
  }
  let updated = ok.length;
  const no = await whyNotYours(u.id, { users: ok });
  if (no) return { error: no };
  if (round.drive.opening) {
    const openingId = round.drive.opening.id;
    try {
      const actor = { id: u.id, today: await companyToday() };
      updated = (await prisma.$transaction(async (tx) => decideInOpening(tx, actor, await holdOpening(tx, openingId), { roundId, userIds: ok, decision, note, reason }), { timeout: 60_000, maxWait: 10_000 })).length;
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      return { error: e.message };
    }
    revalidatePath("/console/openings", "layout");
  } else if (ok.length) {
    if (decision === "PENDING" && (await staysMoved(roundId, ok))) return { error: `This drive moves people on by itself, so without a decision they could move on within a minute. Choose “${DECISION_LABEL[r.kind === "TEST" ? "NOT_SHORTLISTED" : "FAIL"]}” to keep them out, or pause the plan first.` };
    if (decision === "PENDING") await prisma.roundDecision.deleteMany({ where: { roundId, userId: { in: ok } } });
    else {
      await prisma.$transaction(ok.map((userId) => prisma.roundDecision.upsert({
        where: { roundId_userId: { roundId, userId } },
        create: { roundId, userId, decision: decision as Decision, note: note ?? "", decidedById: u.id },
        update: { decision: decision as Decision, ...(note !== undefined && { note }), decidedById: u.id, decidedAt: new Date(), rule: Prisma.DbNull },
      })));
    }
  }
  await audit(u.id, "round.decide", "drive", round.driveId, { roundId, decision, count: updated, skipped });
  refresh(round.driveId);
  revalidatePath(`/console/drives/${round.driveId}/rounds/${roundId}`);
  const parts = [`Updated ${updated} ${round.drive.opening ? (updated === 1 ? "person" : "people") : "student(s)"}.`];
  if (updated < ok.length) parts.push(`${ok.length - updated} withdrew, or were turned down before this job closed.`);
  if (updated && decision === "PENDING" && round.drive.opening && b.drive.rounds[i].moves) parts.push("The plan leaves them there until you let it go on, on their page.");
  if (skipped.didNotTake) parts.push(`${skipped.didNotTake} did not take this round.`);
  if (skipped.startedNext) parts.push(`${skipped.startedNext} already moved on in the next round (change that round first).`);
  if (skipped.offered) parts.push(`${skipped.offered} have an offer, so their result stays until it has ended.`);
  if (skipped.notInRound) parts.push(`${skipped.notInRound} not in this round.`);
  return { ok: true, message: parts.join(" ") };
}

/** Shareable read-only list of a round's shortlisted / passed students (name, college, roll no). */
export async function roundLink(roundId: string, op: "create" | "off" | "new"): Promise<ActionResult> {
  const u = await hiring();
  if (!isId(roundId) || !["create", "off", "new"].includes(op)) return { error: "That didn’t work. Reload the page and try again." };
  const r = await prisma.driveRound.findUnique({ where: { id: roundId }, select: { driveId: true, shareToken: true } });
  if (!r || !tick(u, "DOWNLOADS") || !(await mayRunDrive(u, r.driveId))) return { error: "Round not found." };
  const token = op === "off" ? null : op === "create" && r.shareToken ? r.shareToken : randomBytes(24).toString("base64url");
  if (token !== r.shareToken) {
    await prisma.driveRound.update({ where: { id: roundId }, data: { shareToken: token } });
    await audit(u.id, `link.${op}`, "drive", r.driveId, { roundId });
  }
  revalidatePath(`/console/drives/${r.driveId}/rounds/${roundId}`);
  return { ok: true, data: { token } };
}
