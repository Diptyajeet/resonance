import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, type Db } from './db';
import {
  analysis,
  collection,
  collectionItem,
  comment,
  follow,
  like,
  notification,
  room,
  sculpture,
  track,
  upload,
  user,
} from './schema';
import { storage } from './storage';
import { emptyRooms, withdrawFromRooms } from './withdraw';

/** Called before an account is deleted. Its rows go with it; files are ours to remove. */
export async function removeFilesOf(ownerId: string): Promise<void> {
  const db = await getDb();
  const pieces = await db
    .update(sculpture)
    .set({ visibility: 'private' })
    .where(eq(sculpture.ownerId, ownerId))
    .returning({ id: sculpture.id });
  await withdrawFromRooms(
    db,
    pieces.map(({ id }) => id),
  );
  await emptyRooms(db, eq(room.ownerId, ownerId));
  const files = await db
    .select({ key: track.storageKey, storageId: upload.storageId })
    .from(track)
    .leftJoin(upload, eq(upload.trackId, track.id))
    .where(eq(track.ownerId, ownerId));
  for (const { key, storageId } of files) {
    if (storageId) await storage().cancel(key, storageId);
    else await storage().remove(key);
  }
}

/** Everything saved about a person, with links to their files that work for an hour. */
export async function exportOf(db: Db, ownerId: string) {
  const [profile] = await db
    .select({
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      strikes: user.strikes,
    })
    .from(user)
    .where(eq(user.id, ownerId));
  const pieces = await db
    .select()
    .from(sculpture)
    .innerJoin(track, eq(track.id, sculpture.trackId))
    .leftJoin(analysis, eq(analysis.id, sculpture.analysisId))
    .where(eq(sculpture.ownerId, ownerId));
  const [likes, follows, comments, collections, items, news, rooms] = await Promise.all([
    db.select().from(like).where(eq(like.userId, ownerId)),
    db.select().from(follow).where(eq(follow.userId, ownerId)),
    db.select().from(comment).where(eq(comment.userId, ownerId)),
    db.select().from(collection).where(eq(collection.ownerId, ownerId)),
    db
      .select({ collectionId: collectionItem.collectionId, piece: collectionItem.sculptureId })
      .from(collectionItem)
      .innerJoin(collection, eq(collection.id, collectionItem.collectionId))
      .where(eq(collection.ownerId, ownerId)),
    db.select().from(notification).where(eq(notification.userId, ownerId)),
    db.select().from(room).where(eq(room.ownerId, ownerId)),
  ]);
  return {
    profile,
    // Other people's pieces and names are given by id, because they are not this person's data.
    likes: likes.map(({ sculptureId, createdAt }) => ({ sculptureId, createdAt })),
    follows: follows.map(({ personId, createdAt }) => ({ personId, createdAt })),
    comments: comments.map(({ sculptureId, moment, text, createdAt }) => ({
      sculptureId,
      moment,
      text,
      createdAt,
    })),
    collections: collections.map(({ id, title, open, createdAt }) => ({
      title,
      open,
      createdAt,
      pieces: items.filter((item) => item.collectionId === id).map(({ piece }) => piece),
    })),
    rooms: rooms.map(({ id, createdAt }) => ({ id, createdAt })),
    notifications: news.map(({ kind, sculptureId, createdAt }) => ({
      kind,
      sculptureId,
      createdAt,
    })),
    sculptures: await Promise.all(
      pieces.map(async ({ sculpture: piece, track: file, analysis: found }) => ({
        id: piece.id,
        title: piece.title,
        family: piece.family,
        material: piece.material,
        visibility: piece.visibility,
        createdAt: piece.createdAt,
        fileName: file.fileName,
        rightsConfirmedAt: file.rightsConfirmedAt,
        file: await storage().readLink(file.storageKey, file.type!),
        analysis: found?.data ?? null,
      })),
    ),
  };
}
