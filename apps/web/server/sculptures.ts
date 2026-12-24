import 'server-only';
import type { Analysis } from '@resonance/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { reasonFor } from '@/lib/alike';
import type { Db } from './db';
import { notFound, Refusal } from './http';
import { SEED_KEY } from './house';
import { analysis, job, sculpture, track, user } from './schema';
import { storage } from './storage';
import { withdrawFromRooms } from './withdraw';

type Viewer = { id: string } | null;

/** What anyone may see: measured, not removed, and not from a closed account. */
const standing = and(
  isNotNull(sculpture.analysisId),
  isNull(sculpture.removedAt),
  isNull(user.suspendedAt),
);

/** What every list, search, similarity and the gallery may contain. */
export const listed = and(standing, eq(sculpture.visibility, 'public'))!;

/** The one rule for who may open a sculpture. Every way to reach a piece uses it. */
export const visibleTo = (viewer: Viewer, admin: boolean): SQL =>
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
  x: sculpture.x,
  y: sculpture.y,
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

export const SORTS = ['new', 'title', 'plays'] as const;

export interface Search {
  /** Part of a title or of a maker's name. */
  text?: string;
  family?: Sculpture['family'];
  ownerId?: string;
  sort?: (typeof SORTS)[number];
  most?: number;
  skip?: number;
}

const matching = ({ text, family, ownerId }: Search) => {
  // In a LIKE pattern these three characters have a meaning of their own.
  const pattern = text && `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  return and(
    listed,
    pattern ? or(ilike(sculpture.title, pattern), ilike(user.name, pattern)) : undefined,
    family ? eq(sculpture.family, family) : undefined,
    ownerId ? eq(sculpture.ownerId, ownerId) : undefined,
  );
};

export const listPublic = (db: Db, search: Search = {}): Promise<Sculpture[]> =>
  source(db)
    .where(matching(search))
    .orderBy(
      search.sort === 'title'
        ? asc(sql`lower(${sculpture.title})`)
        : desc(search.sort === 'plays' ? sculpture.plays : sculpture.createdAt),
      asc(sculpture.id),
    )
    .limit(search.most ?? 60)
    .offset(search.skip ?? 0);

export async function countPublic(db: Db, search: Search = {}): Promise<number> {
  const [found] = await db
    .select({ pieces: count() })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .where(matching(search));
  return found!.pieces;
}

const traits = {
  tempo: sql<number>`(${analysis.data}->'rhythm'->>'tempo')::real`,
  tempoClear: sql<boolean>`(${analysis.data}->'rhythm'->>'clear')::boolean`,
  key: sql<string>`${analysis.data}->'harmony'->'key'->>'label'`,
  keyClear: sql<boolean>`(${analysis.data}->'harmony'->'key'->>'clear')::boolean`,
  brightness: sql<number>`(${analysis.data}->'timbre'->>'brightness')::real`,
  roughness: sql<number>`(${analysis.data}->'timbre'->>'roughness')::real`,
  percussive: sql<number>`(${analysis.data}->'stems'->>'percussive')::real`,
};

/** The public pieces that sound most like this one, each with the reason. */
export async function similarTo(db: Db, piece: Sculpture, most = 4) {
  const near = await db
    .select({ ...fields, traits })
    .from(sculpture)
    .innerJoin(user, eq(user.id, sculpture.ownerId))
    .innerJoin(analysis, eq(analysis.id, sculpture.analysisId))
    .where(and(listed, isNotNull(sculpture.fingerprint), ne(sculpture.id, piece.id)))
    .orderBy(
      sql`${sculpture.fingerprint} <=> (select self.fingerprint from ${sculpture} as self where self.id = ${piece.id})`,
      asc(sculpture.id),
    )
    .limit(most);
  const [own] = await db
    .select({ traits })
    .from(analysis)
    .where(eq(analysis.id, piece.analysisId!));
  const heard = (row: NonNullable<typeof own>['traits']) => ({
    ...row,
    tempo: row.tempoClear ? row.tempo : null,
  });
  return near.map(({ traits: theirs, ...found }) => ({
    piece: found as Sculpture,
    reason: reasonFor(heard(own!.traits), heard(theirs)),
  }));
}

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
  if (file!.storageKey.startsWith(SEED_KEY)) return `/tracks/${file!.fileName}`;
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
  if (changes.visibility === 'private') await withdrawFromRooms(db, [id]);
}

/** Removes the piece, its sound file, and its analysis if nothing else uses it. */
export async function destroy(db: Db, id: string, ownerId: string): Promise<void> {
  const found = await findOwn(db, id, ownerId);
  const [file] = await db.select().from(track).where(eq(track.id, found.trackId));
  await db.update(sculpture).set({ visibility: 'private' }).where(eq(sculpture.id, id));
  await withdrawFromRooms(db, [id]);
  // The file goes first. If that fails, the piece is still in the studio and can be deleted again.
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
