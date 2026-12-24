import 'server-only';
import { and, asc, count, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Member } from './auth';
import { newId, type Db } from './db';
import { notFound, Refusal } from './http';
import { notify } from './notifications';
import {
  analysis,
  collection,
  collectionItem,
  comment,
  follow,
  like,
  sculpture,
  user,
} from './schema';
import { findSculpture, listed, type Sculpture } from './sculptures';

type Viewer = { id: string } | null;

/** After three accepted takedowns an account can read, but not take part. */
export function mayTakePart(member: Member): void {
  if (member.suspendedAt) throw new Refusal(403, 'Your account can no longer take part here.');
}

export async function setLike(db: Db, id: string, member: Member, on: boolean): Promise<void> {
  const mine = and(eq(like.sculptureId, id), eq(like.userId, member.id));
  if (!on) {
    await db.delete(like).where(mine);
    return;
  }
  mayTakePart(member);
  const piece = await findSculpture(db, id, member);
  await db.insert(like).values({ sculptureId: id, userId: member.id }).onConflictDoNothing();
  if (piece.ownerId !== member.id) await notify(db, piece.ownerId, member.id, 'like', id);
}

export async function likesOf(db: Db, id: string, viewer: Viewer) {
  const [found] = await db
    .select({
      total: count(),
      mine: sql<boolean>`coalesce(bool_or(${like.userId} = ${viewer?.id ?? ''}), false)`,
    })
    .from(like)
    .where(eq(like.sculptureId, id));
  return found!;
}

/** Closed accounts have no page. */
export async function findPerson(db: Db, id: string) {
  const [found] = await db
    .select({ id: user.id, name: user.name, createdAt: user.createdAt })
    .from(user)
    .where(and(eq(user.id, id), isNull(user.suspendedAt)));
  if (!found) throw notFound();
  return found;
}

export async function setFollow(db: Db, id: string, member: Member, on: boolean): Promise<void> {
  if (!on) {
    await db.delete(follow).where(and(eq(follow.personId, id), eq(follow.userId, member.id)));
    return;
  }
  mayTakePart(member);
  if (id === member.id) throw new Refusal(409, 'You cannot follow yourself.');
  await findPerson(db, id);
  await db.insert(follow).values({ personId: id, userId: member.id }).onConflictDoNothing();
  await notify(db, id, member.id, 'follow', null);
}

export async function followersOf(db: Db, id: string, viewer: Viewer) {
  const [found] = await db
    .select({
      total: count(),
      mine: sql<boolean>`coalesce(bool_or(${follow.userId} = ${viewer?.id ?? ''}), false)`,
    })
    .from(follow)
    .where(eq(follow.personId, id));
  return found!;
}

export async function addComment(
  db: Db,
  id: string,
  member: Member,
  { moment, text }: { moment: number; text: string },
): Promise<string> {
  mayTakePart(member);
  const piece = await findSculpture(db, id, member);
  const [track] = await db
    .select({ duration: sql<number>`(${analysis.data}->'source'->>'duration')::real` })
    .from(analysis)
    .where(eq(analysis.id, piece.analysisId ?? ''));
  if (!track) throw notFound();
  const commentId = newId();
  await db.insert(comment).values({
    id: commentId,
    sculptureId: id,
    userId: member.id,
    moment: Math.min(moment, track.duration),
    text,
  });
  if (piece.ownerId !== member.id) await notify(db, piece.ownerId, member.id, 'comment', id);
  return commentId;
}

export const commentsOn = (db: Db, id: string) =>
  db
    .select({
      id: comment.id,
      userId: comment.userId,
      name: user.name,
      moment: comment.moment,
      text: comment.text,
      createdAt: comment.createdAt,
    })
    .from(comment)
    .innerJoin(user, eq(user.id, comment.userId))
    .where(and(eq(comment.sculptureId, id), isNull(user.suspendedAt)))
    .orderBy(asc(comment.moment), asc(comment.createdAt))
    .limit(200);

/** The writer can delete it, and so can the person whose piece it is on. */
export async function removeComment(db: Db, id: string, member: Member): Promise<void> {
  const gone = await db
    .delete(comment)
    .where(
      and(
        eq(comment.id, id),
        sql`(${comment.userId} = ${member.id} or exists (
          select 1 from ${sculpture}
          where ${sculpture.id} = ${comment.sculptureId} and ${sculpture.ownerId} = ${member.id}))`,
      ),
    )
    .returning({ id: comment.id });
  if (!gone.length) throw notFound();
}

const MOST_COLLECTIONS = 50;
const MOST_ITEMS = 200;

export async function addCollection(
  db: Db,
  member: Member,
  given: { title: string; open: boolean },
): Promise<string> {
  mayTakePart(member);
  const have = await collectionsOf(db, member.id, member);
  if (have.length >= MOST_COLLECTIONS) {
    throw new Refusal(409, `You can have ${MOST_COLLECTIONS} collections.`);
  }
  const id = newId();
  await db.insert(collection).values({ id, ownerId: member.id, ...given });
  return id;
}

export async function findCollection(db: Db, id: string, viewer: Viewer) {
  const [found] = await db
    .select({
      id: collection.id,
      title: collection.title,
      open: collection.open,
      ownerId: collection.ownerId,
      owner: user.name,
    })
    .from(collection)
    .innerJoin(user, eq(user.id, collection.ownerId))
    .where(eq(collection.id, id));
  if (!found) throw notFound();
  if (found.ownerId === viewer?.id) return found;
  // Also hides the collections of closed accounts.
  await findPerson(db, found.ownerId);
  if (!found.open) throw notFound();
  return found;
}

async function ownCollection(db: Db, id: string, member: Member) {
  const found = await findCollection(db, id, member);
  if (found.ownerId !== member.id) throw notFound();
  return found;
}

export async function changeCollection(
  db: Db,
  id: string,
  member: Member,
  changes: { title?: string; open?: boolean },
): Promise<void> {
  await ownCollection(db, id, member);
  if (Object.keys(changes).length) {
    await db.update(collection).set(changes).where(eq(collection.id, id));
  }
}

export async function removeCollection(db: Db, id: string, member: Member): Promise<void> {
  await ownCollection(db, id, member);
  await db.delete(collection).where(eq(collection.id, id));
}

/** Only public pieces, so that a collection never gives away an unlisted link. */
export async function setItem(
  db: Db,
  collectionId: string,
  sculptureId: string,
  member: Member,
  on: boolean,
): Promise<void> {
  await ownCollection(db, collectionId, member);
  if (!on) {
    await db
      .delete(collectionItem)
      .where(
        and(
          eq(collectionItem.collectionId, collectionId),
          eq(collectionItem.sculptureId, sculptureId),
        ),
      );
    return;
  }
  mayTakePart(member);
  const piece = await findSculpture(db, sculptureId, member);
  if (piece.visibility !== 'public' || piece.removedAt) {
    throw new Refusal(409, 'Only public pieces can be collected.');
  }
  const [have] = await db
    .select({ items: count() })
    .from(collectionItem)
    .where(eq(collectionItem.collectionId, collectionId));
  if (have!.items >= MOST_ITEMS) throw new Refusal(409, `It can hold ${MOST_ITEMS} pieces.`);
  await db.insert(collectionItem).values({ collectionId, sculptureId }).onConflictDoNothing();
}

/** What is in a collection now. Pieces that stopped being public are left out. */
export async function itemsOf(db: Db, collectionId: string): Promise<Sculpture[]> {
  const rows = await db
    .select({ piece: sculpture, owner: user.name })
    .from(collectionItem)
    .innerJoin(sculpture, eq(sculpture.id, collectionItem.sculptureId))
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(and(eq(collectionItem.collectionId, collectionId), listed))
    .orderBy(asc(collectionItem.createdAt), asc(sculpture.id));
  return rows.map(({ piece, owner }) => ({ ...piece, owner }));
}

/** A person's collections. `has` says whether one piece is in each of them. */
export const collectionsOf = (db: Db, ownerId: string, viewer: Viewer, pieceId = '') =>
  db
    .select({
      id: collection.id,
      title: collection.title,
      open: collection.open,
      // Counted as a visitor would count them, without pieces that are no longer public.
      pieces: sql<number>`(select count(*)::int from ${collectionItem}
        inner join ${sculpture} on ${sculpture.id} = ${collectionItem.sculptureId}
        inner join ${user} on ${user.id} = ${sculpture.ownerId}
        where ${collectionItem.collectionId} = ${collection.id} and ${listed})`,
      has: sql<boolean>`exists (select 1 from ${collectionItem}
        where ${collectionItem.collectionId} = ${collection.id}
        and ${collectionItem.sculptureId} = ${pieceId})`,
    })
    .from(collection)
    // With a second table in the query, Drizzle writes full column names in the parts above.
    .innerJoin(user, eq(user.id, collection.ownerId))
    .where(
      and(
        eq(collection.ownerId, ownerId),
        viewer?.id === ownerId ? undefined : eq(collection.open, true),
      ),
    )
    .orderBy(desc(collection.createdAt), asc(collection.id));
