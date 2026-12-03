import { isHiringAdmin } from "./access";
import type { Role } from "./session";

export const COMMENT_MAX = 2000;
export const EDIT_WINDOW_MS = 15 * 60 * 1000;

type C = { authorId: string | null; createdAt: Date; deletedAt: Date | null };

/** Author only, not deleted, and strictly inside the edit window. */
export const canEditComment = (c: C, u: { id: string }, now: Date) =>
  c.deletedAt === null && c.authorId !== null && c.authorId === u.id && now.getTime() - c.createdAt.getTime() < EDIT_WINDOW_MS;

/** Whoever may edit, or a hiring admin at any time; never a deleted comment. */
export const canDeleteComment = (c: C, u: { id: string; role: Role }, now: Date) =>
  canEditComment(c, u, now) || (c.deletedAt === null && isHiringAdmin(u));
