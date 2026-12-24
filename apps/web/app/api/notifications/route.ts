import { route } from '@/server/http';
import { markSeen } from '@/server/notifications';

/** Marks everything as read. */
export const POST = route({ who: 'member' }, async ({ db, user }) => {
  await markSeen(db, user.id);
});
