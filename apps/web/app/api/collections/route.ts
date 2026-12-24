import { z } from 'zod';
import { route } from '@/server/http';
import { collectionTitle } from '@/server/shapes';
import { addCollection } from '@/server/social';

export const POST = route(
  {
    who: 'member',
    limit: { name: 'write', max: 120, seconds: 60 },
    body: z.strictObject({ title: collectionTitle, open: z.boolean() }),
  },
  async ({ db, user, body }) => ({ id: await addCollection(db, user, body) }),
);
