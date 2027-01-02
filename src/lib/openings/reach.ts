/** Which openings, and with them which applicants, somebody reaches (roles-and-users, DESIGN section 5). Every page and action of an opening asks here first. */
import { isHiringAdmin } from "../access";
import { prisma } from "../db";
import { may, type Level } from "../modules";
import type { SessionUser } from "../session";
import { openingsIn, sightOf } from "../sight";

type Reader = Pick<SessionUser, "id" | "role" | "collegeId" | "staff">;
const theirs = (u: Reader) => openingsIn(sightOf(u) ?? { organisations: null, openings: [], campus: false, jobs: false });

/** Whoever has all of them. Somebody with no job yet is in nobody's opening, so they are theirs alone too (experienced-candidates BR-5). */
export const allOpenings = (u: Reader, level: Level) => isHiringAdmin(u) || (may(u, "OPENINGS", level) && u.staff?.openings === null);
/** A new job is nobody's yet. */
export const startsOpenings = (u: Reader) => allOpenings(u, "MANAGE");

/** For a list: HR sees every one, as before. */
export const openingsOf = (u: Reader) => (isHiringAdmin(u) ? {} : theirs(u));

/** HR and Company Admin reach all; a company-made role with Openings all or those given to it; nobody else any. An opening of a mandate is Field hiring's. */
export const reachesOpening = async (u: Reader, id: string, level: Level = "SEE", db: Pick<typeof prisma, "opening"> = prisma): Promise<boolean> =>
  isHiringAdmin(u) || (may(u, "OPENINGS", level) && (await db.opening.count({ where: { AND: [{ id }, theirs(u)] } })) > 0);

export async function reachesApplications(u: Reader, ids: string[], level: Level = "SEE"): Promise<boolean> {
  const all = [...new Set(ids)];
  return isHiringAdmin(u) || (may(u, "OPENINGS", level) && (await prisma.application.count({ where: { id: { in: all }, opening: theirs(u) } })) === all.length);
}
