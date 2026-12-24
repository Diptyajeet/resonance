import { z } from 'zod';
import { newId } from '@/server/db';
import { route } from '@/server/http';
import { report, REPORT_REASONS } from '@/server/schema';
import { findSculpture } from '@/server/sculptures';

export const POST = route(
  {
    who: 'anyone',
    limit: { name: 'report', max: 10, seconds: 3600 },
    body: z.object({
      reason: z.enum(REPORT_REASONS),
      details: z.string().trim().max(1000, 'Use 1,000 characters or fewer.'),
    }),
  },
  async ({ db, user, params, body }) => {
    const { id } = await findSculpture(db, params.id!, user);
    await db.insert(report).values({ id: newId(), sculptureId: id, ...body });
  },
);
