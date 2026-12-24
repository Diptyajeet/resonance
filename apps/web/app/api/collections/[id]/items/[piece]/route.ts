import { route } from '@/server/http';
import { setItem } from '@/server/social';

const limit = { name: 'write', max: 120, seconds: 60 };

export const PUT = route({ who: 'member', limit }, ({ db, user, params }) =>
  setItem(db, params.id!, params.piece!, user, true),
);
export const DELETE = route({ who: 'member', limit }, ({ db, user, params }) =>
  setItem(db, params.id!, params.piece!, user, false),
);
