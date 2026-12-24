import { tileAt } from '@/server/gallery';
import { notFound, route } from '@/server/http';

/** One square of the gallery floor, such as /api/gallery/-1.2 */
export const GET = route({ who: 'anyone' }, async ({ db, params }) => {
  const found = /^(-?\d{1,4})\.(-?\d{1,4})$/.exec(params.tile!);
  if (!found) throw notFound();
  return Response.json(await tileAt(db, Number(found[1]), Number(found[2])), {
    // Short, because a piece must leave the gallery soon after it is made private.
    headers: { 'cache-control': 'public, max-age=60' },
  });
});
