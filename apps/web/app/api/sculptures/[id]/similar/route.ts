import { route } from '@/server/http';
import { findSculpture, similarTo } from '@/server/sculptures';

export const GET = route({ who: 'anyone' }, async ({ db, user, params }) => {
  const piece = await findSculpture(db, params.id!, user);
  const found = await similarTo(db, piece, 3);
  return found.map(({ piece: { id, title, x, y }, reason }) => ({ id, title, x, y, reason }));
});
