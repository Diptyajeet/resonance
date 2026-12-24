import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import * as exportRoute from '@/app/api/account/export/route';
import * as adminRoute from '@/app/api/admin/[kind]/[id]/route';
import * as itemRoute from '@/app/api/collections/[id]/items/[piece]/route';
import * as collectionRoute from '@/app/api/collections/[id]/route';
import * as collectionsRoute from '@/app/api/collections/route';
import * as commentReportRoute from '@/app/api/comments/[id]/report/route';
import * as commentRoute from '@/app/api/comments/[id]/route';
import * as newsRoute from '@/app/api/notifications/route';
import * as streamRoute from '@/app/api/notifications/stream/route';
import * as followRoute from '@/app/api/people/[id]/follow/route';
import * as commentsRoute from '@/app/api/sculptures/[id]/comments/route';
import * as likeRoute from '@/app/api/sculptures/[id]/like/route';
import * as pieceRoute from '@/app/api/sculptures/[id]/route';
import { listNews, unseen } from '@/server/notifications';
import { report, sculpture, user } from '@/server/schema';
import {
  collectionsOf,
  commentsOn,
  findCollection,
  findPerson,
  followersOf,
  itemsOf,
  likesOf,
} from '@/server/social';
import { call, finishedPiece, member, withServer } from './setup';

describe('taking part', () => {
  const server = withServer();
  type Person = Awaited<ReturnType<typeof member>>;
  let maker: Person;
  let fan: Person;
  let admin: Person;
  beforeAll(async () => {
    maker = await member(server.db, 'maker');
    fan = await member(server.db, 'fan');
    admin = await member(server.db, 'admin');
  });
  const as = ({ cookie }: Person, id: string, body?: unknown) => ({ cookie, params: { id }, body });
  const set = (id: string, visibility: string) =>
    call(pieceRoute.PATCH, 'PATCH', as(maker, id, { visibility }));

  it('answers "not found" for everything on a private piece', async () => {
    const id = await finishedPiece(server.db, maker.id, 'private');
    const body = { moment: 1, text: 'Hello' };
    expect((await call(likeRoute.PUT, 'PUT', as(fan, id))).status).toBe(404);
    expect((await call(commentsRoute.POST, 'POST', as(fan, id, body))).status).toBe(404);
    const { data } = await call(collectionsRoute.POST, 'POST', {
      cookie: fan.cookie,
      body: { title: 'Mine', open: true },
    });
    const params = { id: data.id, piece: id };
    expect((await call(itemRoute.PUT, 'PUT', { cookie: fan.cookie, params })).status).toBe(404);
  });

  it('counts one like for each person', async () => {
    const id = await finishedPiece(server.db, maker.id, 'public');
    for (let i = 0; i < 2; i++) {
      expect((await call(likeRoute.PUT, 'PUT', as(fan, id))).status).toBe(204);
    }
    expect(await likesOf(server.db, id, fan)).toEqual({ total: 1, mine: true });
    expect(await likesOf(server.db, id, null)).toEqual({ total: 1, mine: false });
    await call(likeRoute.DELETE, 'DELETE', as(fan, id));
    expect(await likesOf(server.db, id, fan)).toEqual({ total: 0, mine: false });
    expect((await call(likeRoute.PUT, 'PUT', { params: { id } })).status).toBe(401);
  });

  it('pins comments to a moment, and lets only the writer or the maker delete them', async () => {
    const id = await finishedPiece(server.db, maker.id, 'public');
    const write = async (moment: number, text: string) =>
      call(commentsRoute.POST, 'POST', as(fan, id, { moment, text }));
    expect((await write(5, '   ')).status).toBe(400);
    expect((await write(5, 'x'.repeat(501))).status).toBe(400);
    const late = (await write(599, 'After the end')).data.id;
    const early = (await write(3, '<b>First</b>')).data.id;
    const found = await commentsOn(server.db, id);
    expect(found.map((comment) => comment.id)).toEqual([early, late]);
    expect(found[1]!.moment).toBeLessThan(599);

    expect((await call(commentRoute.DELETE, 'DELETE', as(admin, early))).status).toBe(404);
    expect((await call(commentRoute.DELETE, 'DELETE', as(fan, early))).status).toBe(204);
    expect((await call(commentRoute.DELETE, 'DELETE', as(maker, late))).status).toBe(204);
    expect(await commentsOn(server.db, id)).toEqual([]);
  });

  it('lets an admin remove a reported comment', async () => {
    const { db } = server;
    const id = await finishedPiece(db, maker.id, 'public');
    const { data } = await call(
      commentsRoute.POST,
      'POST',
      as(fan, id, { moment: 1, text: 'Rude' }),
    );
    const body = { reason: 'offensive', details: '' };
    const sent = await call(commentReportRoute.POST, 'POST', as(maker, data.id, body));
    expect(sent.status).toBe(204);
    const [found] = await db.select().from(report).where(eq(report.commentId, data.id));
    const act = (who: Person) =>
      call(adminRoute.POST, 'POST', {
        cookie: who.cookie,
        params: { kind: 'report', id: found!.id },
        body: { action: 'remove' },
      });
    expect((await act(fan)).status).toBe(404);
    expect((await act(admin)).status).toBe(204);
    expect(await commentsOn(db, id)).toEqual([]);
  });

  it('keeps closed collections and pieces that are no longer public to their owners', async () => {
    const { db } = server;
    const id = await finishedPiece(db, maker.id, 'public');
    const { data } = await call(collectionsRoute.POST, 'POST', {
      cookie: fan.cookie,
      body: { title: 'Night', open: false },
    });
    const shelf = data.id as string;
    const put = (who: Person) =>
      call(itemRoute.PUT, 'PUT', { cookie: who.cookie, params: { id: shelf, piece: id } });
    expect((await put(maker)).status).toBe(404);
    expect((await put(fan)).status).toBe(204);
    await expect(findCollection(db, shelf, maker)).rejects.toThrow('Not found.');
    expect((await collectionsOf(db, fan.id, maker)).map((c) => c.id)).not.toContain(shelf);
    expect((await collectionsOf(db, fan.id, fan, id)).find((c) => c.id === shelf)).toMatchObject({
      pieces: 1,
      has: true,
    });

    const change = (who: Person) =>
      call(collectionRoute.PATCH, 'PATCH', as(who, shelf, { open: true }));
    expect((await change(maker)).status).toBe(404);
    expect((await change(fan)).status).toBe(204);
    expect((await findCollection(db, shelf, null)).title).toBe('Night');
    await set(id, 'unlisted');
    expect(await itemsOf(db, shelf)).toEqual([]);
    expect((await collectionsOf(db, fan.id, null)).find((c) => c.id === shelf)!.pieces).toBe(0);
    expect((await put(fan)).status).toBe(409);
  });

  it('tells followers once, and takes the news back when the piece is hidden', async () => {
    const { db } = server;
    const reader = await member(db, 'reader');
    expect((await call(followRoute.PUT, 'PUT', as(reader, reader.id))).status).toBe(409);
    expect((await call(followRoute.PUT, 'PUT', as(reader, 'nobody'))).status).toBe(404);
    expect((await call(followRoute.PUT, 'PUT', as(reader, maker.id))).status).toBe(204);
    expect((await followersOf(db, maker.id, reader)).mine).toBe(true);

    const id = await finishedPiece(db, maker.id, 'private');
    await set(id, 'public');
    await set(id, 'private');
    expect(await unseen(db, reader.id)).toBe(0);
    await set(id, 'public');
    expect(await listNews(db, reader.id)).toMatchObject([
      { kind: 'published', sculptureId: id, actor: 'maker' },
    ]);

    const { response } = await call(streamRoute.GET, 'GET', { cookie: reader.cookie });
    const stream = response.body!.getReader();
    const { value } = await stream.read();
    expect(new TextDecoder().decode(value)).toBe('data: {"unseen":1}\n\n');
    await stream.cancel();
    await call(newsRoute.POST, 'POST', { cookie: reader.cookie });
    expect(await unseen(db, reader.id)).toBe(0);
    expect((await call(streamRoute.GET, 'GET')).status).toBe(401);
  });

  it('stops a closed account from taking part, and hides what it said', async () => {
    const { db } = server;
    const id = await finishedPiece(db, maker.id, 'public');
    const loud = await member(db, 'loud');
    const body = { moment: 1, text: 'Hello' };
    await call(commentsRoute.POST, 'POST', as(loud, id, body));
    expect(await commentsOn(db, id)).toHaveLength(1);
    await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, loud.id));
    expect(await commentsOn(db, id)).toEqual([]);
    await expect(findPerson(db, loud.id)).rejects.toThrow('Not found.');
    for (const answer of [
      await call(commentsRoute.POST, 'POST', as(loud, id, body)),
      await call(likeRoute.PUT, 'PUT', as(loud, id)),
      await call(followRoute.PUT, 'PUT', as(loud, maker.id)),
    ]) {
      expect(answer.status).toBe(403);
    }
  });

  it('puts all of it in the export, and removes it with the account', async () => {
    const { db } = server;
    const id = await finishedPiece(db, maker.id, 'public');
    const leaver = await member(db, 'leaver');
    await call(likeRoute.PUT, 'PUT', as(leaver, id));
    await call(followRoute.PUT, 'PUT', as(leaver, maker.id));
    await call(commentsRoute.POST, 'POST', as(leaver, id, { moment: 2, text: 'Bye' }));
    const { data } = await call(exportRoute.GET, 'GET', { cookie: leaver.cookie });
    expect(data.likes).toMatchObject([{ sculptureId: id }]);
    expect(data.follows).toMatchObject([{ personId: maker.id }]);
    expect(data.comments).toMatchObject([{ sculptureId: id, moment: 2, text: 'Bye' }]);
    await db.delete(user).where(eq(user.id, leaver.id));
    expect((await likesOf(db, id, null)).total).toBe(0);
    expect(await commentsOn(db, id)).toEqual([]);
    expect(await db.select().from(sculpture).where(eq(sculpture.id, id))).toHaveLength(1);
  });
});
