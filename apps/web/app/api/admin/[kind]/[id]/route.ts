import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { notFound, route } from '@/server/http';
import { revive } from '@/server/jobs';
import { decide, removeReported } from '@/server/moderation';
import { report } from '@/server/schema';

const actions = z.object({ action: z.enum(['accept', 'refuse', 'close', 'remove', 'retry']) });

export const POST = route({ who: 'admin', body: actions }, async ({ db, params, body }) => {
  const id = params.id!;
  const { action } = body;
  if (params.kind === 'takedown' && (action === 'accept' || action === 'refuse')) {
    await decide(db, id, action === 'accept' ? 'accepted' : 'refused');
  } else if (params.kind === 'report' && action === 'close') {
    await db
      .update(report)
      .set({ closedAt: sql`now()` })
      .where(and(eq(report.id, id), isNull(report.closedAt)));
  } else if (params.kind === 'report' && action === 'remove') {
    await removeReported(db, id);
  } else if (params.kind === 'job' && action === 'retry') {
    if (!(await revive(db, id))) throw notFound();
  } else throw notFound();
});
