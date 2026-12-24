import { z } from 'zod';
import { route } from '@/server/http';
import { addComment } from '@/server/social';

export const POST = route(
  {
    who: 'member',
    limit: { name: 'comment', max: 20, seconds: 600 },
    body: z.strictObject({
      moment: z.number().min(0).max(600),
      text: z
        .string()
        .trim()
        .min(1, 'Write something first.')
        .max(500, 'Use 500 characters or fewer.'),
    }),
  },
  async ({ db, user, params, body }) => ({ id: await addComment(db, params.id!, user, body) }),
);
