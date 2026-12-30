/** Made-up jobs on a hiring plan, and people in them. Inside a company's lock (asHome). */
import { randomBytes } from "node:crypto";
import { prisma } from "../../src/lib/db";
import { fingerprint } from "../../src/lib/openings/applicants";

let n = 0;
/** What every one of them needs. */
export async function planBasics(query: (sql: string) => Promise<unknown>) {
  await query(`INSERT INTO "JobRole"(id, name) VALUES ('field', 'Field')`);
  await query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('neha', 'Neha', 'INTERVIEWER', 'x')`);
}

export const makeTest = (id: string) => prisma.assessment.create({ data: { id, title: id, description: "", instructions: "", durationMinutes: 30, questionCount: 10, categoryMix: {}, difficultyMix: {}, proctoring: {}, createdById: "admin", startsAt: new Date("2026-01-01"), endsAt: new Date("2030-01-01"), published: true } });
/** A running job: round 1 a test with the mark 100, round 2 an interview, each moving by itself unless told otherwise. */
export async function job(x: { one?: "PLAN" | null; two?: "PLAN" | null; state?: string } = {}) {
  const k = `j${++n}`;
  await makeTest(`${k}t`);
  await prisma.drive.create({ data: { id: k, title: k, roleId: "field", status: "RUNNING", createdById: "admin", opening: { create: { id: `${k}o`, state: x.state ?? "OPEN", createdById: "admin", places: 5, description: "x", locationId: "pune", activeAt: new Date(), openedAt: new Date(), ...(x.state === "CLOSED" && { closedAt: new Date() }) } }, rounds: { create: [
    { id: `${k}r1`, order: 1, title: "Test", kind: "TEST", assessmentId: `${k}t`, mark: 100, moves: x.one === undefined ? "PLAN" : x.one },
    { id: `${k}r2`, order: 2, title: "Talk", kind: "INTERVIEW", criteria: ["Skill"], moves: x.two === undefined ? "PLAN" : x.two },
  ] } } });
  return k;
}
/** Someone moved into the job, who finished its test with this score. */
export async function person(k: string, iq: number | null, x: { status?: string; warnings?: string[]; purged?: boolean } = {}) {
  const id = `p${++n}`;
  await prisma.user.create({ data: { id, name: id, role: "CANDIDATE", passwordHash: "x" } });
  await prisma.application.create({ data: { id: `${id}a`, openingId: `${k}o`, name: id, email: `${id}@example.test`, phone: "9", source: "Our site", consentText: "Yes", consentAt: new Date(), userId: id, movedAt: new Date(), movedById: "admin" } });
  if (iq !== null) await sat(`${k}t`, id, iq, x);
  return id;
}
export const sat = (assessmentId: string, id: string, iq: number, x: { status?: string; warnings?: string[]; purged?: boolean } = {}) => prisma.attempt.create({ data: {
  id: `${id}t`, assessmentId, candidateId: id, status: (x.status ?? "SUBMITTED") as never, iq, items: [], startedAt: new Date(), deadlineAt: new Date(Date.now() + 3600_000), submittedAt: new Date(), ...(x.purged && { proctorPurgedAt: new Date() }),
  events: { create: (x.warnings ?? []).map((reviewStatus) => ({ type: "TAB_SWITCH", severity: "MEDIUM" as const, message: "x", reviewStatus: reviewStatus as never })) },
} });
export const talked = (k: string, id: string, recommendation: "HIRE" | "HOLD" | "NO_HIRE", ratings: Record<string, number>) => prisma.interviewBooking.create({ data: { roundId: `${k}r2`, studentId: id, interviewerId: "neha", startsAt: new Date(), minutes: 30, status: "DONE", createdById: "admin", scorecard: { create: { recommendation, ratings } } } });
export const at = async (id: string) => (await prisma.roundDecision.findMany({ where: { userId: id }, orderBy: { round: { order: "asc" } } })).map((x) => [x.decision, x.decidedById, x.rule]);

/** Someone who applied to the job themselves and waits for an answer. Returns the code of their private link. */
export async function applied(k: string, x: Record<string, unknown> = {}): Promise<{ id: string; code: string; email: string }> {
  const id = `w${++n}`, code = randomBytes(32).toString("base64url"), email = `${id}@example.test`;
  await prisma.application.create({ data: { id: `${id}a`, openingId: `${k}o`, name: id, email, phone: "9", source: "Our site", consentText: "Yes", consentAt: new Date(), statusHash: fingerprint(code), file: { create: { name: "cv.pdf", type: "pdf", size: 1, sha256: "x", data: Buffer.from("x") } }, ...x } as never });
  return { id: `${id}a`, code, email };
}
