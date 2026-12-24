import { readTicket } from '@resonance/shared/tickets';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as open } from '@/app/api/rooms/route';
import { POST as enter } from '@/app/api/rooms/[id]/enter/route';
import { POST as offer } from '@/app/api/rooms/[id]/pieces/route';
import { GET as work } from '@/app/api/sculptures/[id]/work/route';
import { GET as choose } from '@/app/api/sculptures/route';
import { DELETE as destroy, PATCH as patch } from '@/app/api/sculptures/[id]/route';
import { removeFilesOf } from '@/server/account';
import { newId } from '@/server/db';
import { decide } from '@/server/moderation';
import { room, roomPiece, sculpture, takedown, user } from '@/server/schema';
import { tidyRooms } from '@/server/withdraw';
import { call, finishedPiece, member, withServer } from './setup';

const SECRET = 'rooms-secret';
const server = withServer();
let ada: Awaited<ReturnType<typeof member>>;
let ben: Awaited<ReturnType<typeof member>>;
/** Everything the room service was asked to withdraw. */
let withdrawn: string[] = [];
let serviceDown = false;

beforeAll(async () => {
  ada = await member(server.db, 'ada');
  ben = await member(server.db, 'ben');
});
beforeEach(() => {
  withdrawn = [];
  serviceDown = false;
  vi.stubEnv('ROOMS_URL', 'ws://rooms.test');
  vi.stubEnv('ROOMS_SECRET', SECRET);
  vi.stubGlobal(
    'fetch',
    async (address: string, { headers }: { headers: { authorization: string } }) => {
      if (serviceDown) throw new Error('down');
      const id = /^http:\/\/rooms\.test\/rooms\/([\w-]+)\/withdraw$/.exec(address)![1]!;
      const given = headers.authorization.replace('Bearer ', '');
      const ticket = await readTicket(SECRET, given, 'withdraw', id, Date.now());
      withdrawn.push(`${id} ${ticket!.piece}`);
      return new Response(null, { status: 204 });
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const openWith = async (piece: string, cookie = ada.cookie) =>
  call(open, 'POST', { cookie, body: { piece } });
const come = async (id: string, cookie?: string) => {
  const answer = await call(enter, 'POST', { cookie, params: { id } });
  const ticket = answer.data?.ticket
    ? await readTicket(SECRET, answer.data.ticket, 'enter', id, Date.now())
    : null;
  return { ...answer, ticket };
};

describe('coming in', () => {
  it('needs an account to open a room, and only the link to enter', async () => {
    const piece = await finishedPiece(server.db, ada.id, 'unlisted');
    expect((await call(open, 'POST', { body: { piece } })).status).toBe(401);
    const { id } = (await openWith(piece)).data;
    const own = await come(id, ada.cookie);
    expect(own.ticket).toMatchObject({
      who: ada.id,
      name: 'ada',
      maker: true,
      piece: { id: piece },
    });
    expect((await come(id, ben.cookie)).ticket).toMatchObject({ who: ben.id, maker: false });
    const guest = await come(id);
    expect(guest.ticket).toMatchObject({ name: 'Guest', maker: false });
    // The same browser stays the same guest. Its cookie cannot be guessed from the name.
    const cookie = guest.response.headers.getSetCookie()[0]!;
    expect(cookie).toMatch(/HttpOnly/i);
    const [value] = cookie.split(';');
    expect((await come(id, value)).ticket!.who).toBe(guest.ticket!.who);
    expect(guest.ticket!.who).not.toContain(value!.split('=')[1]);
    expect((await come('nothing')).status).toBe(404);
  });

  it('is over when the account of its maker is closed', async () => {
    const eve = await member(server.db, 'eve');
    const piece = await finishedPiece(server.db, ada.id, 'public');
    const { id } = (await openWith(piece, eve.cookie)).data;
    await server.db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, eve.id));
    expect((await come(id)).status).toBe(404);
    expect((await openWith(piece, eve.cookie)).status).toBe(403);
  });
});

describe('private pieces never reach a room', () => {
  it('not even for their owner', async () => {
    const hidden = await finishedPiece(server.db, ada.id, 'private');
    const rooms = await server.db.$count(room);
    expect((await openWith(hidden)).status).toBe(404);
    expect(await server.db.$count(room)).toBe(rooms);

    const { id } = (await openWith(await finishedPiece(server.db, ada.id, 'public'))).data;
    const asked = { cookie: ada.cookie, params: { id }, body: { piece: hidden } };
    expect((await call(offer, 'POST', asked)).status).toBe(404);
    const seen = await call(work, 'GET', { cookie: ada.cookie, params: { id: hidden } });
    expect(seen.status).toBe(404);
    const list = await call(choose, 'GET', { cookie: ada.cookie });
    expect(list.data.map((found: { id: string }) => found.id)).not.toContain(hidden);
  });

  it('and leave it at once when they become private, are removed or deleted', async () => {
    const leave: Record<string, (piece: string) => Promise<unknown>> = {
      private: (id) =>
        call(patch, 'PATCH', {
          cookie: ada.cookie,
          params: { id },
          body: { visibility: 'private' },
        }),
      deleted: (id) => call(destroy, 'DELETE', { cookie: ada.cookie, params: { id } }),
      removed: async (id) => {
        const request = newId();
        const details = { link: 'x', name: 'x', email: 'x', work: 'x' };
        await server.db.insert(takedown).values({ id: request, sculptureId: id, ...details });
        await decide(server.db, request, 'accepted');
      },
    };
    for (const [how, run] of Object.entries(leave)) {
      const piece = await finishedPiece(server.db, ada.id, 'public');
      const { id } = (await openWith(piece, ben.cookie)).data;
      withdrawn = [];
      await run(piece);
      expect(withdrawn, how).toEqual([`${id} ${piece}`]);
      expect((await come(id)).ticket!.piece, how).toBeNull();
    }
  });

  it('and all at once when an account ends', async () => {
    const cy = await member(server.db, 'cy');
    const pieces = [
      await finishedPiece(server.db, cy.id, 'public'),
      await finishedPiece(server.db, cy.id, 'unlisted'),
    ];
    const rooms: string[] = [];
    for (const piece of pieces) rooms.push((await openWith(piece, ben.cookie)).data.id);
    await removeFilesOf(cy.id);
    expect(withdrawn.sort()).toEqual(pieces.map((piece, i) => `${rooms[i]} ${piece}`).sort());
  });

  it('and rooms that end are emptied first, because nobody can tell them anything later', async () => {
    const dan = await member(server.db, 'dan');
    const piece = await finishedPiece(server.db, ada.id, 'public');
    const own = (await openWith(piece, dan.cookie)).data.id;
    await removeFilesOf(dan.id);
    expect(withdrawn).toEqual([`${own} ${piece}`]);

    withdrawn = [];
    const old = (await openWith(piece, ben.cookie)).data.id;
    const fresh = (await openWith(piece, ben.cookie)).data.id;
    const createdAt = new Date(Date.now() - 31 * 24 * 3600 * 1000);
    await server.db.update(room).set({ createdAt }).where(eq(room.id, old));
    await tidyRooms(server.db);
    expect(withdrawn).toEqual([`${old} ${piece}`]);
    expect((await come(old)).status).toBe(404);
    expect((await come(fresh)).ticket!.piece).toMatchObject({ id: piece });
  });

  it('and are asked back again if the room service was away', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const piece = await finishedPiece(server.db, ada.id, 'public');
    const { id } = (await openWith(piece, ben.cookie)).data;
    serviceDown = true;
    await call(destroy, 'DELETE', { cookie: ada.cookie, params: { id: piece } });
    expect(await server.db.$count(sculpture, eq(sculpture.id, piece))).toBe(0);
    expect(quiet).toHaveBeenCalled();
    serviceDown = false;
    await tidyRooms(server.db);
    expect(withdrawn).toEqual([`${id} ${piece}`]);
    expect(await server.db.$count(roomPiece, eq(roomPiece.sculptureId, piece))).toBe(0);
    quiet.mockRestore();
  });
});

it('offers what someone may choose: public pieces and their own shared ones', async () => {
  const shared = await finishedPiece(server.db, ada.id, 'unlisted');
  const ids = async (cookie?: string) =>
    (await call(choose, 'GET', { cookie })).data.map((found: { id: string }) => found.id);
  expect(await ids(ada.cookie)).toContain(shared);
  expect(await ids(ben.cookie)).not.toContain(shared);
  expect(await ids()).not.toContain(shared);
});

it('says so when the site has no room service', async () => {
  vi.stubEnv('ROOMS_SECRET', '');
  const piece = await finishedPiece(server.db, ada.id, 'public');
  expect((await openWith(piece)).status).toBe(503);
  // Hiding a piece still works.
  const hide = { cookie: ada.cookie, params: { id: piece }, body: { visibility: 'private' } };
  expect((await call(patch, 'PATCH', hide)).status).toBe(204);
});
