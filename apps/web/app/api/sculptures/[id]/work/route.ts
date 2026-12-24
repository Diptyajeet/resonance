import { workOf } from '@/lib/visitor-works';
import { HOUSE } from '@/server/house';
import { route } from '@/server/http';
import { findSculpture } from '@/server/sculptures';

/** What a listening room needs to show a piece. Always answers as it would to a stranger. */
export const GET = route({ who: 'anyone' }, async ({ db, params }) => {
  const piece = await findSculpture(db, params.id!, null);
  return { ...(await workOf(db, piece)), by: piece.ownerId === HOUSE ? null : piece.owner };
});
