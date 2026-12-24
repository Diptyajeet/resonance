import { z } from 'zod';
import { route } from '@/server/http';
import { cancelUpload, finishUpload, partLinks } from '@/server/uploads';

/** Fresh links, for an upload that was interrupted. */
export const GET = route({ who: 'member' }, async ({ db, user, params }) => ({
  links: await partLinks(db, user.id, params.id!),
}));

export const POST = route(
  {
    who: 'member',
    body: z.object({ tags: z.array(z.string().regex(/^"?[\w-]{1,80}"?$/)).max(10) }),
  },
  async ({ db, user, params, body }) => ({
    sculptureId: await finishUpload(db, user.id, params.id!, body.tags),
  }),
);

export const DELETE = route({ who: 'member' }, ({ db, user, params }) =>
  cancelUpload(db, user.id, params.id!),
);
