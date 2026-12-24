import { z } from 'zod';
import { route } from '@/server/http';
import { collectionTitle } from '@/server/shapes';
import { changeCollection, removeCollection } from '@/server/social';

const limit = { name: 'write', max: 120, seconds: 60 };

export const PATCH = route(
  {
    who: 'member',
    limit,
    body: z.strictObject({ title: collectionTitle.optional(), open: z.boolean().optional() }),
  },
  ({ db, user, params, body }) => changeCollection(db, params.id!, user, body),
);
export const DELETE = route({ who: 'member', limit }, ({ db, user, params }) =>
  removeCollection(db, params.id!, user),
);
