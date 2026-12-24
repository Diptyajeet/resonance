import { z } from 'zod';
import { route } from '@/server/http';
import { openRoom } from '@/server/rooms';

export const POST = route(
  {
    who: 'member',
    limit: { name: 'room', max: 20, seconds: 3600 },
    body: z.strictObject({ piece: z.string().max(64) }),
  },
  async ({ db, user, body }) => ({ id: await openRoom(db, user, body.piece) }),
);
