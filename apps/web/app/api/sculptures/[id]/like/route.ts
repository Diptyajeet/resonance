import { route } from '@/server/http';
import { setLike } from '@/server/social';

const limit = { name: 'like', max: 60, seconds: 60 };

export const PUT = route({ who: 'member', limit }, ({ db, user, params }) =>
  setLike(db, params.id!, user, true),
);
export const DELETE = route({ who: 'member', limit }, ({ db, user, params }) =>
  setLike(db, params.id!, user, false),
);
