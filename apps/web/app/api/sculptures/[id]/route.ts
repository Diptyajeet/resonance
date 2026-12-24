import { z } from 'zod';
import { route } from '@/server/http';
import { FAMILIES, MATERIALS, VISIBILITIES } from '@/server/schema';
import { change, destroy } from '@/server/sculptures';

export const PATCH = route(
  {
    who: 'member',
    limit: { name: 'write', max: 120, seconds: 60 },
    body: z.strictObject({
      title: z
        .string()
        .trim()
        .min(1, 'Give it a name.')
        .max(80, 'Use 80 characters or fewer.')
        .optional(),
      family: z.enum(FAMILIES).optional(),
      material: z.enum(MATERIALS).optional(),
      visibility: z.enum(VISIBILITIES).optional(),
    }),
  },
  ({ db, user, params, body }) => change(db, params.id!, user.id, body),
);

export const DELETE = route({ who: 'member' }, ({ db, user, params }) =>
  destroy(db, params.id!, user.id),
);
