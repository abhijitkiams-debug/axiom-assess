import "server-only";
import { prisma } from "./db";
import { canDeleteComment, canEditComment } from "./comments";
import type { Role } from "./session";
import type { CommentRow } from "@/components/CommentThread";

const fmt = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Newest first, live comments only. Callers must already have checked the view is "full", or for an application that this is HR. */
export async function loadComments(
  u: { id: string; role: Role },
  where: { candidateId: string; attemptId?: string } | { applicationId: string },
  opts: { before?: Date; take: number } = { take: 200 },
  teamIds?: string[], // set for team roles: attempt labels outside their team are hidden
): Promise<{ rows: CommentRow[]; olderBefore: string | null }> {
  const list = await prisma.comment.findMany({
    where: { ...where, deletedAt: null, ...(opts.before ? { createdAt: { lt: opts.before } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.take + 1,
    select: { id: true, text: true, createdAt: true, editedAt: true, deletedAt: true, authorId: true, author: { select: { name: true } }, attempt: { select: { assessmentId: true, assessment: { select: { title: true } } } } },
  });
  const page = list.slice(0, opts.take);
  const now = new Date();
  return {
    rows: page.map((c) => ({
      id: c.id,
      text: c.text,
      author: c.authorId ? c.author?.name ?? null : null,
      when: fmt(c.createdAt),
      edited: c.editedAt !== null,
      attemptLabel: c.attempt && (!teamIds || teamIds.includes(c.attempt.assessmentId)) ? c.attempt.assessment.title : null,
      canEdit: canEditComment(c, u, now),
      canDelete: canDeleteComment(c, u, now),
    })),
    olderBefore: list.length > opts.take ? page[page.length - 1].createdAt.toISOString() : null,
  };
}
