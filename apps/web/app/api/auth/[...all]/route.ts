import { getAuth } from '@/server/auth';
import { hasAccounts } from '@/server/env';

const handle = async (request: Request) =>
  hasAccounts() ? (await getAuth()).handler(request) : new Response(null, { status: 404 });

export { handle as GET, handle as POST };
