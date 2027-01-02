/**
 * Whose candidates, tests and drives somebody reaches (roles-and-users, DESIGN section 5). Pure: it gives conditions for the same query, never a question per row.
 * Undefined is everything: HR, Company Admin, and the team roles, who are let in test by test instead.
 */
import type { Prisma } from "@prisma/client";
import { may } from "./modules";
import type { SessionUser } from "./session";

/** Null is all of them. `me` only for a company-made role. `campus` and `jobs`: may open campus drives, and openings' rounds. */
export type Sight = { organisations: string[] | null; openings: string[] | null; me?: string; campus: boolean; jobs: boolean } | undefined;

export function sightOf(u: Pick<SessionUser, "id" | "role" | "collegeId" | "staff">): Sight {
  if (u.role === "COLLEGE_ADMIN") return { organisations: [u.collegeId ?? "__none__"], openings: [], campus: true, jobs: false };
  if (u.role !== "STAFF") return undefined;
  const { organisations, openings } = u.staff ?? { organisations: [], openings: [] };
  return { organisations, openings, me: u.id, campus: may(u, "CAMPUS", "SEE"), jobs: may(u, "OPENINGS", "SEE") };
}

const all = (s: Sight): s is undefined => !s || (!s.organisations && !s.openings);
const either = <T extends object>(parts: T[]): T | { OR: T[] } => (parts.length === 1 ? parts[0] : { OR: parts });
/** A mandate's job is Field hiring's, so "all openings" is without them. */
export const openingsIn = (s: NonNullable<Sight>): Prisma.OpeningWhereInput => (s.openings ? { id: { in: s.openings } } : { mandate: null });

/** From an organisation they reach, or moved into an opening they reach. Whoever is in neither takes all of both. */
export function peopleIn(s: Sight): Prisma.UserWhereInput {
  if (!s || all(s)) return {};
  return either<Prisma.UserWhereInput>([
    { collegeId: s.organisations ? { in: s.organisations } : { not: null } },
    ...(s.openings?.length === 0 ? [] : [{ applications: { some: s.openings ? { openingId: { in: s.openings } } : { opening: { mandate: null } } } }]),
  ]);
}

export function testsIn(s: Sight): Prisma.AssessmentWhereInput {
  if (!s || all(s)) return {};
  const given: Prisma.AssessmentWhereInput[] = s.organisations
    ? [{ collegeId: { in: s.organisations } }, { assignments: { some: { collegeId: { in: s.organisations } } } }]
    : [{ collegeId: { not: null } }, { assignments: { some: {} } }, { driveRounds: { none: {} } }];
  if (!s.me) return { OR: given };
  return { OR: [
    ...given, { createdById: s.me },
    { driveRounds: { some: { drive: { opening: null, ...(s.organisations && { colleges: { some: { collegeId: { in: s.organisations } } } }) } } } },
    { driveRounds: { some: { drive: { opening: openingsIn(s) } } } },
  ] };
}

export function drivesIn(s: Sight): Prisma.DriveWhereInput {
  if (!s) return {};
  const parts: Prisma.DriveWhereInput[] = [
    ...(s.campus ? [{ opening: null, ...(s.organisations && { colleges: { some: { collegeId: { in: s.organisations } } } }) }] : []),
    ...(s.jobs ? [{ opening: openingsIn(s) }] : []),
  ];
  return parts.length ? either(parts) : { id: { in: [] } };
}

/** A drive's rounds and settings are everyone's in it, as a test is. Deciding about a person isn't: that goes by whether they reach the person. */
export const wholeDrive = (s: Sight, d: { colleges: { collegeId: string }[]; opening: { id: string } | null }): boolean =>
  !s || (!!s.me && (d.opening ? !s.openings || s.openings.includes(d.opening.id) : !s.organisations || d.colleges.every((c) => s.organisations!.includes(c.collegeId))));

/** The organisations in the lists they choose from. */
export const collegesIn = (s: Sight): Prisma.CollegeWhereInput => (s?.organisations ? { id: { in: s.organisations } } : {});
/** An Organisation Admin's one organisation, which wins over what the address asks for. Nobody else has one. */
export const ownCollege = (s: Sight): string | undefined => (s && !s.me ? s.organisations?.[0] : undefined);

/** What `whole` reads of a test. */
export const OF_TEST = {
  collegeId: true, createdById: true, assignments: { select: { collegeId: true } },
  driveRounds: { select: { drive: { select: { colleges: { select: { collegeId: true } }, opening: { select: { id: true, mandate: { select: { id: true } } } } } } } },
} as const satisfies Prisma.AssessmentSelect;
type Facts = Prisma.AssessmentGetPayload<{ select: typeof OF_TEST }>;

/** A test is changed for everyone who has it. So it is theirs to change only when all of those are within reach. */
export function whole(s: Sight, t: Facts): boolean {
  if (!s || all(s)) return true;
  if (!s.me) return !!t.collegeId && !!s.organisations?.includes(t.collegeId);
  const jobs = t.driveRounds.flatMap((r) => r.drive.opening ?? []);
  const colleges = [t.collegeId, ...t.assignments.map((a) => a.collegeId), ...t.driveRounds.flatMap((r) => r.drive.colleges.map((c) => c.collegeId))].filter((c): c is string => !!c);
  if (!colleges.length && !jobs.length) return t.createdById === s.me || !s.organisations;
  return colleges.every((c) => !s.organisations || s.organisations.includes(c)) && jobs.every((o) => (s.openings ? s.openings.includes(o.id) : !o.mandate));
}
