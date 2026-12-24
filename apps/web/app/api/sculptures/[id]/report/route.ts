import { newId } from '@/server/db';
import { hasAccounts } from '@/server/env';
import { notFound, route } from '@/server/http';
import { reportShape } from '@/server/moderation';
import { report } from '@/server/schema';
import { findSculpture } from '@/server/sculptures';

export const POST = route(
  { who: 'anyone', limit: { name: 'report', max: 10, seconds: 3600 }, body: reportShape },
  async ({ db, user, params, body }) => {
    if (!hasAccounts()) throw notFound();
    const { id } = await findSculpture(db, params.id!, user);
    await db.insert(report).values({ id: newId(), sculptureId: id, ...body });
  },
);
