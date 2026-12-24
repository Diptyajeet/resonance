import { isAdmin } from '@/server/auth';
import { notFound, route } from '@/server/http';
import { stillOf } from '@/server/looks';
import { findSculpture } from '@/server/sculptures';

export const GET = route({ who: 'anyone' }, async ({ db, user, params }) => {
  const piece = await findSculpture(db, params.id!, user, isAdmin(user));
  if (!piece.analysisId) throw notFound();
  const still = await stillOf(db, piece);
  return new Response(new Uint8Array(still), {
    headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=300' },
  });
});
