import { eq, sql } from 'drizzle-orm';
import { countUse, Refusal, route, visitorKey } from '@/server/http';
import { sculpture } from '@/server/schema';
import { findSculpture } from '@/server/sculptures';

/** Counts a play, unless it is the owner's own or the same visitor's within an hour. */
export const POST = route({ who: 'anyone' }, async ({ db, user, params, request }) => {
  const { id, ownerId } = await findSculpture(db, params.id!, user);
  if (user?.id === ownerId) return;
  try {
    await countUse(db, `play:${id}:${user?.id ?? visitorKey(request)}`, 1, 3600);
  } catch (error) {
    if (error instanceof Refusal) return;
    throw error;
  }
  await db
    .update(sculpture)
    .set({ plays: sql`${sculpture.plays} + 1` })
    .where(eq(sculpture.id, id));
});
