import { z } from 'zod';
import { hasAccounts } from '@/server/env';
import { notFound, route } from '@/server/http';
import { requestTakedown } from '@/server/moderation';

export const POST = route(
  {
    who: 'anyone',
    limit: { name: 'takedown', max: 10, seconds: 3600 },
    body: z.object({
      link: z.string().trim().min(1, 'Add the link to the piece.').max(500),
      name: z.string().trim().min(1, 'Add your name.').max(120),
      email: z.email('Add an email address we can answer.').max(200),
      work: z.string().trim().min(1, 'Say which work is yours.').max(2000),
      honest: z.literal(true, 'Confirm that the request is true.'),
    }),
  },
  async ({ db, body: { link, name, email, work } }) => {
    // Without accounts nobody could read it, and there is no music by visitors.
    if (!hasAccounts()) throw notFound();
    return requestTakedown(db, { link, name, email, work });
  },
);
