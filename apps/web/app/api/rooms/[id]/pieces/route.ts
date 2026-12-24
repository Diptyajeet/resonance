import { z } from 'zod';
import { route } from '@/server/http';
import { offerPiece } from '@/server/rooms';

export const POST = route(
  {
    // The host can be a guest. The room itself knows who the host is.
    who: 'anyone',
    limit: { name: 'offer', max: 30, seconds: 60 },
    body: z.strictObject({ piece: z.string().max(64) }),
  },
  async ({ db, params, body }) => ({ ticket: await offerPiece(db, params.id!, body.piece) }),
);
