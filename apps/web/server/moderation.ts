import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { newId, type Db } from './db';
import { siteUrl } from './env';
import { notFound } from './http';
import { sendMail } from './mail';
import { comment, job, report, REPORT_REASONS, sculpture, takedown, track, user } from './schema';
import { withdrawFromRooms } from './withdraw';

export const STRIKES = 3;

export const reportShape = z.object({
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000, 'Use 1,000 characters or fewer.'),
});

export interface Request {
  link: string;
  name: string;
  email: string;
  work: string;
}

/** Saves a request even when its link matches nothing, so an admin can still read it. */
export async function requestTakedown(db: Db, request: Request): Promise<void> {
  const id = /\/s\/([\w-]{16})(?:[/?#]|$)/.exec(request.link)?.[1];
  const [piece] = id
    ? await db.select({ id: sculpture.id }).from(sculpture).where(eq(sculpture.id, id))
    : [];
  await db.insert(takedown).values({ id: newId(), sculptureId: piece?.id, ...request });
}

export const openTakedowns = (db: Db) =>
  db
    .select({
      id: takedown.id,
      link: takedown.link,
      name: takedown.name,
      email: takedown.email,
      work: takedown.work,
      createdAt: takedown.createdAt,
      sculptureId: takedown.sculptureId,
      title: sculpture.title,
      owner: user.name,
      strikes: user.strikes,
    })
    .from(takedown)
    .leftJoin(sculpture, eq(sculpture.id, takedown.sculptureId))
    .leftJoin(user, eq(user.id, sculpture.ownerId))
    .where(isNull(takedown.decision))
    .orderBy(takedown.createdAt);

export const openReports = (db: Db) =>
  db
    .select({
      id: report.id,
      reason: report.reason,
      details: report.details,
      createdAt: report.createdAt,
      sculptureId: report.sculptureId,
      title: sculpture.title,
      comment: comment.text,
    })
    .from(report)
    .innerJoin(sculpture, eq(sculpture.id, report.sculptureId))
    .leftJoin(comment, eq(comment.id, report.commentId))
    .where(isNull(report.closedAt))
    .orderBy(report.createdAt);

export const deadJobs = (db: Db) =>
  db
    .select({ id: job.id, error: job.error, createdAt: job.createdAt, fileName: track.fileName })
    .from(job)
    .innerJoin(track, eq(track.id, job.trackId))
    .where(eq(job.state, 'dead'))
    .orderBy(desc(job.createdAt));

/** Accepting hides the piece and adds a strike. The third strike closes the account. */
export async function decide(db: Db, id: string, decision: 'accepted' | 'refused') {
  const told = await db.transaction(async (tx) => {
    const [request] = await tx
      .update(takedown)
      .set({ decision, decidedAt: sql`now()` })
      .where(and(eq(takedown.id, id), isNull(takedown.decision)))
      .returning();
    if (!request) throw notFound();
    if (decision === 'refused' || !request.sculptureId) return null;
    const [piece] = await tx
      .update(sculpture)
      .set({ removedAt: sql`now()` })
      // A second request about the same piece must not count twice.
      .where(and(eq(sculpture.id, request.sculptureId), isNull(sculpture.removedAt)))
      .returning();
    if (!piece) return null;
    const [owner] = await tx
      .update(user)
      .set({
        strikes: sql`${user.strikes} + 1`,
        suspendedAt: sql`case when ${user.strikes} + 1 >= ${STRIKES} then coalesce(${user.suspendedAt}, now()) else ${user.suspendedAt} end`,
      })
      .where(eq(user.id, piece.ownerId))
      .returning();
    return { piece, owner: owner! };
  });
  if (!told) return;
  const { piece, owner } = told;
  // The third strike hides everything they have.
  const hidden = owner.suspendedAt
    ? await db.select({ id: sculpture.id }).from(sculpture).where(eq(sculpture.ownerId, owner.id))
    : [piece];
  await withdrawFromRooms(
    db,
    hidden.map(({ id }) => id),
  );
  await sendMail({
    to: owner.email,
    subject: `"${piece.title}" was removed`,
    text: `Someone told us that they own the music in "${piece.title}". We agreed and removed the piece. Only you can see it now.\n\n${
      owner.suspendedAt
        ? 'This was the third time, so your account can no longer add tracks and your pieces are hidden.'
        : `After ${STRIKES} accepted requests an account is closed to new tracks. Yours has ${owner.strikes}.`
    }\n\nIf you think this is a mistake, answer the message or write to us through ${siteUrl()}/takedown.`,
  });
}

/** Deletes the comment that a report is about. The report goes with it. */
export async function removeReported(db: Db, reportId: string): Promise<void> {
  const [found] = await db.select().from(report).where(eq(report.id, reportId));
  if (!found?.commentId) throw notFound();
  await db.delete(comment).where(eq(comment.id, found.commentId));
}
