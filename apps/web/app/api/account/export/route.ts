import { exportOf } from '@/server/account';
import { route } from '@/server/http';

export const GET = route(
  { who: 'member', limit: { name: 'export', max: 10, seconds: 3600 } },
  async ({ db, user }) =>
    new Response(JSON.stringify(await exportOf(db, user.id), null, 2), {
      headers: {
        'content-type': 'application/json',
        'content-disposition': 'attachment; filename="my-data.json"',
        'cache-control': 'no-store',
      },
    }),
);
