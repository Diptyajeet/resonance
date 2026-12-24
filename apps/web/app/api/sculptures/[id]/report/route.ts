import { newId } from '@/server/db';
import { route } from '@/server/http';
import { reportShape } from '@/server/moderation';
import { report } from '@/server/schema';
import { findSculpture } from '@/server/sculptures';

export const POST = route(
  { who: 'anyone', limit: { name: 'report', max: 10, seconds: 3600 }, body: reportShape },
  async ({ db, user, params, body }) => {
    const { id } = await findSculpture(db, params.id!, user);
    await db.insert(report).values({ id: newId(), sculptureId: id, ...body });
  },
);
