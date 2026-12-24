import { eq } from 'drizzle-orm';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import * as cronRoute from '@/app/api/cron/layout/route';
import * as tileRoute from '@/app/api/gallery/[tile]/route';
import * as stillRoute from '@/app/api/sculptures/[id]/still/route';
import * as pieceRoute from '@/app/api/sculptures/[id]/route';
import { reasonFor, type Traits } from '@/lib/alike';
import { TILE } from '@/lib/tiles';
import { floorPlan, settle, tidy, tileAt } from '@/server/gallery';
import { CLOSEST, LONGEST_MOVE } from '@/server/layout';
import { collection, collectionItem, sculpture, user, VISIBILITIES } from '@/server/schema';
import { addSeedWorks } from '@/server/seed';
import { countPublic, findSculpture, listPublic, similarTo } from '@/server/sculptures';
import { itemsOf } from '@/server/social';
import { call, finishedPiece, member, person, withServer } from './setup';

describe('gallery', () => {
  const server = withServer();
  let owner: Awaited<ReturnType<typeof member>>;
  let other: typeof owner;
  beforeAll(async () => {
    await addSeedWorks(server.db);
    owner = await member(server.db, 'owner');
    other = await member(server.db, 'other');
  });

  const everything = async () => {
    const tiles = await floorPlan(server.db);
    const found = await Promise.all(tiles.map(([x, y]) => tileAt(server.db, x, y)));
    expect(found.map((tile) => tile.length)).toEqual(tiles.map(([, , pieces]) => pieces));
    return found.flat();
  };

  it('starts with the seed works, once, and each on its own spot', async () => {
    await addSeedWorks(server.db);
    const pieces = await everything();
    expect(pieces).toHaveLength(24);
    expect(new Set(pieces.map(({ id }) => id)).size).toBe(24);
    for (const a of pieces) {
      expect(a.form.length).toBeGreaterThan(500);
      for (const b of pieces) {
        if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(CLOSEST - 0.01);
      }
    }
  });

  it('never shows a hidden piece in any list, whatever its state', async () => {
    const { db } = server;
    const seed = await findSculpture(db, 'slow-glass', null);
    const shelf = 'shelf-for-tests0';
    await db.insert(collection).values({ id: shelf, ownerId: other.id, title: 'Shelf' });
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          visibility: fc.constantFrom(...VISIBILITIES),
          removed: fc.boolean(),
          closed: fc.boolean(),
          // It may have been public before, and still have a place on the floor.
          wasPublic: fc.boolean(),
        }),
        async ({ visibility, removed, closed, wasPublic }) => {
          const ownerId = await person(db);
          const id = await finishedPiece(db, ownerId, wasPublic ? 'public' : visibility);
          if (wasPublic) await settle(db, id);
          await db.insert(collectionItem).values({ collectionId: shelf, sculptureId: id });
          await db
            .update(sculpture)
            .set({ visibility, removedAt: removed ? new Date() : null })
            .where(eq(sculpture.id, id));
          if (closed) {
            await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, ownerId));
          }
          const open = visibility === 'public' && !removed && !closed;
          const has = (list: { id: string }[]) => list.some((piece) => piece.id === id);
          if (!open) expect(has(await everything())).toBe(false);
          await settle(db, id);
          expect(has(await everything())).toBe(open);
          expect(has(await listPublic(db, { text: ownerId }))).toBe(open);
          expect(await countPublic(db, { text: ownerId })).toBe(open ? 1 : 0);
          expect(has(await listPublic(db, { ownerId }))).toBe(open);
          expect(has(await itemsOf(db, shelf))).toBe(open);
          const alike = await similarTo(db, seed, 1000);
          expect(alike.some(({ piece }) => piece.id === id)).toBe(open);
        },
      ),
      { numRuns: 24 },
    );
  });

  it('gives a piece its place when published, and frees it when made private', async () => {
    const id = await finishedPiece(server.db, owner.id, 'private');
    const set = (visibility: string) =>
      call(pieceRoute.PATCH, 'PATCH', {
        cookie: owner.cookie,
        params: { id },
        body: { visibility },
      });
    const place = async () => {
      const [row] = await server.db.select().from(sculpture).where(eq(sculpture.id, id));
      return row!.x === null ? null : [row!.x, row!.y];
    };
    const before = new Map((await everything()).map((piece) => [piece.id, [piece.x, piece.y]]));
    expect((await set('public')).status).toBe(204);
    const [x, y] = (await place())!;
    for (const piece of await everything()) {
      if (piece.id !== id) expect([piece.x, piece.y]).toEqual(before.get(piece.id));
    }
    const params = { tile: `${Math.floor(x! / TILE)}.${Math.floor(y! / TILE)}` };
    const { data } = await call(tileRoute.GET, 'GET', { params });
    expect(data.map((piece: { id: string }) => piece.id)).toContain(id);
    expect((await call(tileRoute.GET, 'GET', { params: { tile: '1;drop' } })).status).toBe(404);
    await set('unlisted');
    expect(await place()).toBeNull();
  });

  it('keeps everyone nearly in place, however often it is tidied', async () => {
    const before = await everything();
    for (let i = 0; i < 12; i++) await tidy(server.db);
    const after = new Map((await everything()).map((piece) => [piece.id, piece]));
    for (const { id, x, y } of before) {
      const now = after.get(id)!;
      expect(Math.hypot(now.x - x, now.y - y)).toBeLessThanOrEqual(LONGEST_MOVE * 2);
    }
  });

  it('runs the scheduled job only with the secret', async () => {
    const get = (headers = {}) => call(cronRoute.GET, 'GET', { origin: null, headers });
    expect((await get()).status).toBe(401);
    process.env.CRON_SECRET = 'cron-secret';
    expect((await get({ authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await get({ authorization: 'Bearer cron-secret' })).status).toBe(200);
    delete process.env.CRON_SECRET;
  });

  it('draws a still picture for those who may see the piece', async () => {
    const id = await finishedPiece(server.db, owner.id, 'private');
    const get = (cookie?: string) => call(stillRoute.GET, 'GET', { cookie, params: { id } });
    expect((await get()).status).toBe(404);
    expect((await get(other.cookie)).status).toBe(404);
    const { status, response } = await get(owner.cookie);
    expect(status).toBe(200);
    const picture = Buffer.from(await response.arrayBuffer());
    expect(picture.subarray(8, 12).toString()).toBe('WEBP');
    const again = await get(owner.cookie);
    expect(Buffer.from(await again.response.arrayBuffer()).equals(picture)).toBe(true);
  });

  it('finds pieces by title or maker, and takes signs literally', async () => {
    const { db } = server;
    const titles = async (text: string) => (await listPublic(db, { text })).map((p) => p.title);
    expect(await titles('slow GL')).toEqual(['Slow Glass']);
    expect((await titles('resonance')).length).toBe(24);
    expect(await titles('%')).toEqual([]);
    expect(await titles("'; drop table user; --")).toEqual([]);
    const pages = await Promise.all(
      [0, 10, 20].map((skip) =>
        listPublic(db, { ownerId: 'house', sort: 'title', most: 10, skip }),
      ),
    );
    expect(new Set(pages.flat().map(({ id }) => id)).size).toBe(24);
  });

  it('orders similar pieces by distance and leaves out the piece itself', async () => {
    const piece = await findSculpture(server.db, 'undertow', null);
    const found = await similarTo(server.db, piece, 5);
    expect(found).toHaveLength(5);
    expect(found.map(({ piece: { id } }) => id)).not.toContain('undertow');
    for (const { reason } of found) expect(reason).toMatch(/^(Close|Same key)/);
  });
});

describe('reasons', () => {
  const base: Traits = {
    tempo: 100,
    key: 'A minor',
    keyClear: true,
    brightness: 0.4,
    roughness: 0.3,
    percussive: 0.2,
  };
  const far: Traits = {
    tempo: 140,
    key: 'C major',
    keyClear: true,
    brightness: 0.9,
    roughness: 0.9,
    percussive: 0.9,
  };
  it('names what is really close, and nothing else', () => {
    expect(reasonFor(base, { ...far, tempo: 101, brightness: 0.41 })).toBe(
      'Close in brightness and tempo',
    );
    expect(reasonFor(base, { ...far, tempo: 200 })).toBe('Close in tempo');
    expect(reasonFor(base, { ...far, key: 'A minor' })).toBe('Same key');
    expect(reasonFor(base, { ...far, key: 'A minor', keyClear: false })).toMatch(/^Close when/);
    expect(reasonFor({ ...base, tempo: null }, { ...far, tempo: 100 })).toMatch(/^Close when/);
  });
});
