import { route } from '@/server/http';
import { removeComment } from '@/server/social';

export const DELETE = route({ who: 'member' }, ({ db, user, params }) =>
  removeComment(db, params.id!, user),
);
