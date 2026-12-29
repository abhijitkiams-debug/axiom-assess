import bcrypt from "bcryptjs";
import { prisma } from "./db";
import { Refused } from "./people/changes";
import { rateLimit } from "./ratelimit";

/** Their own password, typed again before something that counts, such as signing or resigning. `todo` ends "then come back to …". */
export async function samePerson(userId: string, password: string, todo: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true, passwordChangedAt: true, mustChangePassword: true } });
  if (user.mustChangePassword) throw new Refused(`Set your own password first, then come back to ${todo}.`);
  if (!(await rateLimit(`pw:${userId}`, 8, 60_000))) throw new Refused("Too many tries. Wait a minute, then try again.");
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new Refused("That password is incorrect.");
  return user;
}
