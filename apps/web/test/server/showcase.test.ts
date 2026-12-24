import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as authRoute from '@/app/api/auth/[...all]/route';
import * as pieceRoute from '@/app/api/sculptures/[id]/route';
import * as reportRoute from '@/app/api/sculptures/[id]/report/route';
import * as takedownRoute from '@/app/api/takedowns/route';
import { proxy } from '@/proxy';
import { call, finishedPiece, member, withServer } from './setup';

describe('a site without accounts', () => {
  const server = withServer();
  let owner: Awaited<ReturnType<typeof member>>;
  beforeAll(async () => {
    owner = await member(server.db, 'owner');
    vi.stubEnv('ACCOUNTS', 'off');
  });
  afterAll(() => vi.unstubAllEnvs());

  it('knows nobody, even with a sign-in from before', async () => {
    const { cookie } = owner;
    const params = { id: await finishedPiece(server.db, owner.id, 'public') };
    const change = { cookie, params, body: { title: 'Mine' } };
    expect((await call(pieceRoute.PATCH, 'PATCH', change)).status).toBe(401);
    const address = 'http://localhost:3100/api/auth/sign-up/email';
    expect((await authRoute.POST(new Request(address, { method: 'POST' }))).status).toBe(404);
  });

  it('takes no messages that nobody could read', async () => {
    const params = { id: await finishedPiece(server.db, owner.id, 'public') };
    const report = { reason: 'spam', details: '' };
    expect((await call(reportRoute.POST, 'POST', { params, body: report })).status).toBe(404);
    const body = { link: '/s/x', name: 'A', email: 'a@example.com', work: 'Mine', honest: true };
    expect((await call(takedownRoute.POST, 'POST', { body })).status).toBe(404);
  });

  it('leads pages for members to the explanation, and leaves the others alone', () => {
    const goes = (path: string) =>
      proxy(new NextRequest(`http://localhost:3100${path}`)).headers.get('location');
    for (const path of ['/sign-in', '/sign-up', '/studio/abc', '/account', '/admin', '/takedown'])
      expect(goes(path)).toBe('http://localhost:3100/create');
    for (const path of ['/', '/create', '/gallery', '/works/undertow', '/embed/quarry'])
      expect(goes(path)).toBeNull();
  });
});
