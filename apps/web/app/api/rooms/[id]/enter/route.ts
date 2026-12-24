import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { siteUrl } from '@/server/env';
import { route } from '@/server/http';
import { enterRoom } from '@/server/rooms';

const COOKIE = 'guest';

export const POST = route(
  { who: 'anyone', limit: { name: 'enter', max: 60, seconds: 60 } },
  async ({ db, user, params, request }) => {
    const known = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{32})(?:;|$)`).exec(
      request.headers.get('cookie') ?? '',
    )?.[1];
    // Lets someone without an account come back as the same person after a lost connection.
    const guest = known ?? randomBytes(24).toString('base64url');
    const answer = NextResponse.json(await enterRoom(db, params.id!, user, guest));
    if (!user && !known) {
      answer.cookies.set(COOKIE, guest, {
        httpOnly: true,
        sameSite: 'lax',
        secure: siteUrl().startsWith('https:'),
        path: '/api/rooms',
        maxAge: 24 * 60 * 60,
      });
    }
    return answer;
  },
);
