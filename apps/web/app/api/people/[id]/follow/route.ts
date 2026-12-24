import { route } from '@/server/http';
import { setFollow } from '@/server/social';

const limit = { name: 'follow', max: 60, seconds: 60 };

export const PUT = route({ who: 'member', limit }, ({ db, user, params }) =>
  setFollow(db, params.id!, user, true),
);
export const DELETE = route({ who: 'member', limit }, ({ db, user, params }) =>
  setFollow(db, params.id!, user, false),
);
