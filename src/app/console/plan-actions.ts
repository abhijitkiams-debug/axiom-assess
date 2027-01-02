"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { HIRING_ROLES } from "@/lib/access";
import { mayRunDrive } from "@/lib/access-server";
import { requireRole, type SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { reachesApplications } from "@/lib/openings/reach";
import { companyToday } from "@/lib/people/access";
import { Refused, type Actor } from "@/lib/people/changes";
import { pauseDrive, pausePerson } from "@/lib/plan/pause";
import { copyPlanOn, savePlan, setRound } from "@/lib/plan/plans";
import type { ActionResult } from "./actions";

// hiring-plan Part A: Company Admin and HR set how a role is hired. The rules are in src/lib/plan.

const WRONG = "That didn’t work. Reload the page and try again.";
const id = z.string().max(64);
const SETTINGS = { mark: z.number().nullable(), minutes: z.number().nullable(), interviewerIds: z.array(id).max(200), proof: z.boolean(), days: z.number().nullable(), moves: z.literal("PLAN").nullable() };
const planSchema = z.object({ roleId: id, rounds: z.array(z.object({ ...SETTINGS, title: z.string().max(500), kind: z.enum(["TEST", "INTERVIEW"]), assessmentId: id.nullable(), criteria: z.array(z.string().max(200)).max(50) })).max(50) });
const roundSchema = z.object({ roundId: id, ...SETTINGS });

/** A role's plan is every future job's, so it stays with HR. The rest is a drive's or a person's: a company-made role has to run that drive. */
async function change(work: (actor: Actor) => Promise<ActionResult>, mine?: (u: SessionUser) => Promise<boolean>): Promise<ActionResult> {
  const u = await (mine ? requireRole(...HIRING_ROLES, "STAFF") : requireRole(...HIRING_ROLES));
  let done: ActionResult;
  try {
    if (mine && u.role === "STAFF" && !(await mine(u))) return { error: WRONG };
    done = await work({ id: u.id, today: await companyToday() });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return { error: e.message };
  }
  revalidatePath("/console", "layout");
  return done;
}

export async function saveHiringPlan(input: unknown): Promise<ActionResult> {
  return change(async (actor) => {
    const p = planSchema.safeParse(input);
    if (!p.success) return { error: WRONG };
    await savePlan(actor, p.data.roleId, p.data.rounds);
    return { ok: true, message: "Saved. New jobs for this role start with it. Jobs that are already there keep their own rounds." };
  });
}

export async function takeRolePlan(_: ActionResult, f: FormData): Promise<ActionResult> {
  const driveId = String(f.get("driveId") ?? "");
  return change(async (actor) => {
    const n = await copyPlanOn(actor, driveId);
    return { ok: true, message: n === 1 ? "1 round added." : `${n} rounds added.` };
  }, (u) => mayRunDrive(u, driveId));
}

export async function pauseMoves(driveId: string, on: boolean): Promise<ActionResult> {
  return change(async (actor) => {
    await pauseDrive(actor, String(driveId), on === true);
    return { ok: true, message: on === true ? "Paused. Nobody moves on by themselves until you let the plan go on." : "The plan goes on. Whoever is ready moves on within a minute." };
  }, (u) => mayRunDrive(u, String(driveId)));
}

export async function pausePlanFor(applicationId: string, on: boolean): Promise<ActionResult> {
  return change(async (actor) => {
    await pausePerson(actor, String(applicationId), on === true);
    return { ok: true, message: on === true ? "Paused. The plan leaves them where they are." : "The plan goes on. If they are ready, they move on within a minute." };
  }, (u) => reachesApplications(u, [String(applicationId)], "MANAGE"));
}

export async function saveRoundSettings(input: unknown): Promise<ActionResult> {
  const p = roundSchema.safeParse(input);
  return change(async (actor) => {
    if (!p.success) return { error: WRONG };
    const { roundId, ...x } = p.data;
    await setRound(actor, roundId, x);
    return { ok: true, message: "Saved." };
  }, async (u) => {
    const r = p.success && (await prisma.driveRound.findUnique({ where: { id: p.data.roundId }, select: { driveId: true } }));
    return !!r && mayRunDrive(u, r.driveId);
  });
}
