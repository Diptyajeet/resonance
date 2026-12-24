import 'server-only';
import { PRODUCT_NAME } from '@resonance/shared';
import { count, eq, sql } from 'drizzle-orm';
import { seedTracks } from '@/lib/works';
import type { Db } from './db';
import { tidy } from './gallery';
import { HOUSE, SEED_KEY } from './house';
import { analysis, sculpture, track, user } from './schema';

/**
 * Puts the seed works in the database, so that likes, comments, search and similarity treat
 * them like any other piece. Their id is their address. Runs at every start and does nothing
 * when they are already there.
 */
export async function addSeedWorks(db: Db): Promise<void> {
  const tracks = seedTracks();
  const [have] = await db
    .select({ pieces: count() })
    .from(sculpture)
    .where(eq(sculpture.ownerId, HOUSE));
  if (have!.pieces >= tracks.length) return;
  await db.transaction(async (tx) => {
    // Online, several copies of the app can start at the same time.
    await tx.execute(sql`select pg_advisory_xact_lock(7301)`);
    await tx
      .insert(user)
      .values({ id: HOUSE, name: PRODUCT_NAME, email: 'house@resonance.invalid' })
      .onConflictDoNothing();
    for (const { slug, title, family, analysis: data } of tracks) {
      const id = slug;
      await tx
        .insert(track)
        .values({
          id,
          ownerId: HOUSE,
          fileName: `${slug}.mp3`,
          storageKey: `${SEED_KEY}${slug}`,
          bytes: 0,
          type: 'audio/mpeg',
          rightsConfirmedAt: sql`now()`,
        })
        .onConflictDoNothing();
      await tx
        .insert(analysis)
        .values({
          id,
          ownerId: HOUSE,
          sha256: data.source.sha256,
          version: data.analysisVersion,
          data,
        })
        .onConflictDoNothing();
      await tx
        .insert(sculpture)
        .values({
          id,
          ownerId: HOUSE,
          trackId: id,
          analysisId: id,
          title,
          family,
          fingerprint: data.fingerprint,
          visibility: 'public',
        })
        .onConflictDoNothing();
    }
  });
  await tidy(db);
}
