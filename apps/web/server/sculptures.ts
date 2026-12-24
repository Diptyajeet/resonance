import 'server-only';
import type { Analysis } from '@resonance/shared';
import { and, desc, eq, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from './db';
import { notFound, Refusal } from './http';
import { analysis, job, sculpture, track, user } from './schema';
import { storage } from './storage';

type Viewer = { id: string } | null;

/** What anyone may see: measured, not removed, and not from a closed account. */
const standing = and(
  isNotNull(sculpture.analysisId),
  isNull(sculpture.removedAt),
  isNull(user.suspendedAt),
);

/** The one rule for who may open a sculpture. Every way to reach a piece uses it. */
const visibleTo = (viewer: Viewer, admin: boolean): SQL =>
  or(
    viewer ? eq(sculpture.ownerId, viewer.id) : undefined,
    // Admins decide about reported pieces, but have no business with private ones.
    admin ? ne(sculpture.visibility, 'private') : undefined,
    and(standing, ne(sculpture.visibility, 'private')),
  )!;

const fields = {
  id: sculpture.id,
  ownerId: sculpture.ownerId,
  owner: user.name,
  title: sculpture.title,
  family: sculpture.family,
  material: sculpture.material,
  visibility: sculpture.visibility,
  removedAt: sculpture.removedAt,
  plays: sculpture.plays,
  createdAt: sculpture.createdAt,
  trackId: sculpture.trackId,
  analysisId: sculpture.analysisId,
};

const source = (db: Db) =>
  db.select(fields).from(sculpture).innerJoin(user, eq(user.id, sculpture.ownerId)).$dynamic();

export type Sculpture = Awaited<ReturnType<typeof source>>[number];

/** Private and missing pieces give the same answer. */
export async function findSculpture(db: Db, id: string, viewer: Viewer, admin = false) {
  const [found] = await source(db).where(and(eq(sculpture.id, id), visibleTo(viewer, admin)));
  if (!found) throw notFound();
  return found;
}

export async function findOwn(db: Db, id: string, ownerId: string): Promise<Sculpture> {
  const [found] = await source(db).where(and(eq(sculpture.id, id), eq(sculpture.ownerId, ownerId)));
  if (!found) throw notFound();
  return found;
}

export const listPublic = (db: Db, most = 60): Promise<Sculpture[]> =>
  source(db)
    .where(and(standing, eq(sculpture.visibility, 'public')))
    .orderBy(desc(sculpture.createdAt))
    .limit(most);

/** Everything a person has, with how far its analysis is. */
export const listOwn = (db: Db, ownerId: string) =>
  db
    .select({ ...fields, state: job.state, progress: job.progress, error: job.error })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .innerJoin(job, eq(job.trackId, sculpture.trackId))
    .where(eq(sculpture.ownerId, ownerId))
    .orderBy(desc(sculpture.createdAt));

export async function jobOf(db: Db, trackId: string) {
  const [found] = await db.select().from(job).where(eq(job.trackId, trackId));
  return found!;
}

export async function analysisOf(db: Db, { analysisId }: Sculpture): Promise<Analysis> {
  if (!analysisId) throw notFound();
  const [found] = await db.select().from(analysis).where(eq(analysis.id, analysisId));
  return found!.data;
}

export async function audioLink(db: Db, { trackId }: Sculpture): Promise<string> {
  const [file] = await db.select().from(track).where(eq(track.id, trackId));
  return storage().readLink(file!.storageKey, file!.type!);
}

export type Changes = Partial<
  Pick<typeof sculpture.$inferInsert, 'title' | 'family' | 'material' | 'visibility'>
>;

export async function change(db: Db, id: string, ownerId: string, changes: Changes) {
  const found = await findOwn(db, id, ownerId);
  if (!found.analysisId && (changes.visibility ?? 'private') !== 'private') {
    throw new Refusal(409, 'Wait until the track has been measured.');
  }
  if (found.removedAt) throw new Refusal(409, 'This piece was removed after a takedown request.');
  await db
    .update(sculpture)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(eq(sculpture.id, id));
}

/** Removes the piece, its sound file, and its analysis if nothing else uses it. */
export async function destroy(db: Db, id: string, ownerId: string): Promise<void> {
  const found = await findOwn(db, id, ownerId);
  const [file] = await db.select().from(track).where(eq(track.id, found.trackId));
  // The file goes first. If that fails, the piece is still listed and can be deleted again.
  await storage().remove(file!.storageKey);
  await db.transaction(async (tx) => {
    await tx.delete(track).where(eq(track.id, found.trackId));
    if (found.analysisId) {
      await tx
        .delete(analysis)
        .where(
          and(
            eq(analysis.id, found.analysisId),
            sql`not exists (select 1 from ${sculpture} where ${sculpture.analysisId} = ${found.analysisId})`,
          ),
        );
    }
  });
}
