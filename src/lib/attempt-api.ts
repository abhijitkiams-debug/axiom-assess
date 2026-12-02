import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "./db";
import { apiUser } from "./auth";
import { finalizeAttempt, GRACE_MS } from "./engine/attempt";

/** Loads the caller's own attempt; auto-submits it if the deadline passed. */
export async function ownAttempt(id: string) {
  const u = await apiUser("CANDIDATE");
  if (!u) return { error: NextResponse.json({ error: "Not signed in" }, { status: 401 }) };
  let attempt = await prisma.attempt.findUnique({ where: { id } });
  if (!attempt || attempt.candidateId !== u.id) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (attempt.status === "IN_PROGRESS" && Date.now() > attempt.deadlineAt.getTime() + GRACE_MS) {
    attempt = (await finalizeAttempt(attempt.id, "AUTO_SUBMITTED", "Time expired")) ?? attempt;
  }
  return { attempt, user: u };
}

export const ended = (status: string) => NextResponse.json({ error: "This attempt has ended.", status }, { status: 409 });

export const SNAPSHOT_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;
export const MAX_SNAPSHOT = 180_000; // ~135 KB image
