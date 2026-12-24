import { isAdmin } from '@/server/auth';
import { route } from '@/server/http';
import { analysisOf, findSculpture } from '@/server/sculptures';

export const GET = route({ who: 'anyone' }, async ({ db, user, params }) => {
  const piece = await findSculpture(db, params.id!, user, isAdmin(user));
  return Response.json(
    { analysis: await analysisOf(db, piece) },
    { headers: { 'cache-control': 'private, no-cache' } },
  );
});
