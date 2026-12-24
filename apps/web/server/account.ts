import 'server-only';
import { eq } from 'drizzle-orm';
import { getDb, type Db } from './db';
import { analysis, sculpture, track, upload, user } from './schema';
import { storage } from './storage';

/** Called before an account is deleted. Its rows go with it; files are ours to remove. */
export async function removeFilesOf(ownerId: string): Promise<void> {
  const db = await getDb();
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
  return {
    profile,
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
