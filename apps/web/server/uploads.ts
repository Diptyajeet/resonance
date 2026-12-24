import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, count, eq, lt, sql } from 'drizzle-orm';
import { newId, type Db } from './db';
import { countUse, notFound, Refusal } from './http';
import { enqueue } from './jobs';
import { sculpture, track, upload } from './schema';
import { soundType, storage } from './storage';

export const MOST_BYTES = 40 * 1024 * 1024;
/** R2 accepts parts of 5 MB or more. Smaller parts lose less when a connection drops. */
export const PART_BYTES = 5 * 1024 * 1024;

const DAY = 24 * 60 * 60 * 1000;
const NEW_ACCOUNT_DAYS = 7;
const LIMITS = { fresh: { daily: 5, total: 10 }, settled: { daily: 25, total: 200 } };

interface Uploader {
  id: string;
  createdAt: Date;
  suspendedAt?: Date | null;
}

export const isNewAccount = ({ createdAt }: Uploader) =>
  Date.now() - createdAt.getTime() < NEW_ACCOUNT_DAYS * DAY;

export async function startUpload(db: Db, user: Uploader, fileName: string, bytes: number) {
  if (user.suspendedAt) throw new Refusal(403, 'This account can no longer add tracks.');
  await forgetOldUploads(db, user.id);
  const { daily, total } = LIMITS[isNewAccount(user) ? 'fresh' : 'settled'];
  const [all] = await db.select({ n: count() }).from(track).where(eq(track.ownerId, user.id));
  if (all!.n >= total) {
    throw new Refusal(403, `This account can keep ${total} tracks. Delete one to add another.`);
  }
  // Counts uploads, not tracks, so deleting one does not make room for another today.
  const tooMany = `You can add ${daily} tracks a day for now. Try again tomorrow.`;
  await countUse(db, `daily-upload:${user.id}`, daily, 24 * 60 * 60, tooMany);

  const storageKey = randomBytes(24).toString('hex');
  const storageId = await storage().start(storageKey);
  const id = newId();
  await db.transaction(async (tx) => {
    const now = new Date();
    await tx
      .insert(track)
      .values({ id, ownerId: user.id, fileName, storageKey, bytes, rightsConfirmedAt: now });
    await tx.insert(upload).values({ trackId: id, storageId });
  });
  return id;
}

async function findUpload(db: Db, ownerId: string, trackId: string) {
  const [row] = await db
    .select()
    .from(upload)
    .innerJoin(track, eq(track.id, upload.trackId))
    .where(and(eq(upload.trackId, trackId), eq(track.ownerId, ownerId)));
  if (!row) throw notFound();
  return { ...row.track, storageId: row.upload.storageId };
}

/** Fresh links for every part. An upload that lost its connection asks for these again. */
export async function partLinks(db: Db, ownerId: string, trackId: string): Promise<string[]> {
  const { storageKey, storageId, bytes } = await findUpload(db, ownerId, trackId);
  const parts = Math.ceil(bytes / PART_BYTES);
  return Promise.all(
    Array.from({ length: parts }, (_, i) => storage().partLink(storageKey, storageId, i + 1)),
  );
}

export async function cancelUpload(db: Db, ownerId: string, trackId: string): Promise<void> {
  const { storageKey, storageId } = await findUpload(db, ownerId, trackId);
  await storage().cancel(storageKey, storageId);
  await db.delete(track).where(eq(track.id, trackId));
}

/** "slow-glass.mp3" becomes "Slow glass". */
function titleFrom(fileName: string): string {
  const words = fileName
    .replace(/\.[^.]{1,5}$/, '')
    .replace(/[-_\s]+/g, ' ')
    .trim()
    .slice(0, 80);
  return words ? words[0]!.toUpperCase() + words.slice(1) : 'Untitled';
}

/** Joins the parts, looks at what really arrived, and only then puts it in the queue. */
export async function finishUpload(db: Db, ownerId: string, trackId: string, tags: string[]) {
  const found = await findUpload(db, ownerId, trackId);
  if (tags.length !== Math.ceil(found.bytes / PART_BYTES)) {
    throw new Refusal(400, 'Some of the file is missing.');
  }
  await storage().finish(found.storageKey, found.storageId, tags);
  const size = await storage().size(found.storageKey);
  const type = soundType(await storage().head(found.storageKey, 16));
  if (!type || size !== found.bytes || size > MOST_BYTES) {
    await storage().remove(found.storageKey);
    await db.delete(track).where(eq(track.id, trackId));
    throw new Refusal(
      422,
      type
        ? 'The file did not arrive whole. Try again.'
        : 'This is not an MP3, WAV, FLAC, OGG or M4A file.',
    );
  }
  const title = titleFrom(found.fileName);
  const id = newId();
  await db.transaction(async (tx) => {
    await tx.delete(upload).where(eq(upload.trackId, trackId));
    await tx.update(track).set({ type }).where(eq(track.id, trackId));
    await tx.insert(sculpture).values({ id, ownerId, trackId, title });
    await enqueue(tx as Db, ownerId, trackId);
  });
  return id;
}

/** Uploads that were never finished must not count against the limit for ever. */
async function forgetOldUploads(db: Db, ownerId: string): Promise<void> {
  const old = await db
    .select({ trackId: upload.trackId })
    .from(upload)
    .innerJoin(track, eq(track.id, upload.trackId))
    .where(and(eq(track.ownerId, ownerId), lt(upload.createdAt, sql`now() - interval '1 day'`)));
  for (const { trackId } of old) await cancelUpload(db, ownerId, trackId);
}
