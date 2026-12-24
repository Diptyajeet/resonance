import 'server-only';
import { and, count, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { newId, type Db } from './db';
import { HOUSE } from './house';
import { follow, notification, sculpture, user, type NEWS } from './schema';
import { visibleTo } from './sculptures';

type Kind = (typeof NEWS)[number];

/** Tells one person something. The same thing twice, such as a repeated like, is told once. */
export async function notify(
  db: Db,
  userId: string,
  actorId: string,
  kind: Kind,
  sculptureId: string | null,
): Promise<void> {
  if (userId === HOUSE) return;
  if (kind !== 'comment') {
    const [told] = await db
      .select({ id: notification.id })
      .from(notification)
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.actorId, actorId),
          eq(notification.kind, kind),
          sculptureId === null
            ? isNull(notification.sculptureId)
            : eq(notification.sculptureId, sculptureId),
        ),
      )
      .limit(1);
    if (told) return;
  }
  await db.insert(notification).values({ id: newId(), userId, actorId, kind, sculptureId });
}

/** A piece that is made private and public again is not news a second time. */
export async function tellFollowers(db: Db, ownerId: string, sculptureId: string): Promise<void> {
  const [told] = await db
    .select({ id: notification.id })
    .from(notification)
    .where(and(eq(notification.kind, 'published'), eq(notification.sculptureId, sculptureId)))
    .limit(1);
  if (told) return;
  const followers = await db
    .select({ userId: follow.userId })
    .from(follow)
    .where(eq(follow.personId, ownerId));
  if (!followers.length) return;
  await db.insert(notification).values(
    followers.map(({ userId }) => ({
      id: newId(),
      userId,
      actorId: ownerId,
      kind: 'published' as const,
      sculptureId,
    })),
  );
}

/** News about a piece disappears with the right to see it. */
const readable = (userId: string) =>
  and(
    eq(notification.userId, userId),
    isNull(user.suspendedAt),
    or(isNull(notification.sculptureId), visibleTo({ id: userId }, false)),
  );

export async function unseen(db: Db, userId: string): Promise<number> {
  const [found] = await db
    .select({ news: count() })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.actorId))
    .leftJoin(sculpture, eq(sculpture.id, notification.sculptureId))
    .where(and(readable(userId), isNull(notification.seenAt)));
  return found!.news;
}

export const listNews = (db: Db, userId: string) =>
  db
    .select({
      id: notification.id,
      kind: notification.kind,
      createdAt: notification.createdAt,
      seenAt: notification.seenAt,
      actorId: notification.actorId,
      actor: user.name,
      sculptureId: notification.sculptureId,
      title: sculpture.title,
    })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.actorId))
    .leftJoin(sculpture, eq(sculpture.id, notification.sculptureId))
    .where(readable(userId))
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(50);

export const markSeen = (db: Db, userId: string) =>
  db
    .update(notification)
    .set({ seenAt: sql`now()` })
    .where(and(eq(notification.userId, userId), isNull(notification.seenAt)));
