import { eq } from 'drizzle-orm';
import { newId } from '@/server/db';
import { notFound, route } from '@/server/http';
import { reportShape } from '@/server/moderation';
import { comment, report } from '@/server/schema';
import { findSculpture } from '@/server/sculptures';

export const POST = route(
  { who: 'anyone', limit: { name: 'report', max: 10, seconds: 3600 }, body: reportShape },
  async ({ db, user, params, body }) => {
    const [found] = await db.select().from(comment).where(eq(comment.id, params.id!));
    if (!found) throw notFound();
    const { id: sculptureId } = await findSculpture(db, found.sculptureId, user);
    await db.insert(report).values({ id: newId(), sculptureId, commentId: found.id, ...body });
  },
);
