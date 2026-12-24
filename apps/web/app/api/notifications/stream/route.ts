import { eventStream } from '@/server/events';
import { route } from '@/server/http';
import { unseen } from '@/server/notifications';

/** How many unread notifications there are, sent again whenever that changes. */
export const GET = route({ who: 'member' }, async ({ db, user, request }) =>
  eventStream(request, 3000, async () => ({ unseen: await unseen(db, user.id) })),
);
