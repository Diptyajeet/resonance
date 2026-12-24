import { isAdmin } from '@/server/auth';
import { route } from '@/server/http';
import { audioLink, findSculpture } from '@/server/sculptures';

export const GET = route({ who: 'anyone' }, async ({ db, user, params }) => {
  const piece = await findSculpture(db, params.id!, user, isAdmin(user));
  return new Response(null, {
    status: 302,
    headers: { location: await audioLink(db, piece), 'cache-control': 'no-store' },
  });
});
