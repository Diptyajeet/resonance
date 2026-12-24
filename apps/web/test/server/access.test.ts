import { eq } from 'drizzle-orm';
import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import * as analysisRoute from '@/app/api/sculptures/[id]/analysis/route';
import * as audioRoute from '@/app/api/sculptures/[id]/audio/route';
import * as playsRoute from '@/app/api/sculptures/[id]/plays/route';
import * as progressRoute from '@/app/api/sculptures/[id]/progress/route';
import * as reportRoute from '@/app/api/sculptures/[id]/report/route';
import * as pieceRoute from '@/app/api/sculptures/[id]/route';
import * as adminRoute from '@/app/api/admin/[kind]/[id]/route';
import * as exportRoute from '@/app/api/account/export/route';
import * as takedownRoute from '@/app/api/takedowns/route';
import * as uploadRoute from '@/app/api/uploads/[id]/route';
import * as uploadsRoute from '@/app/api/uploads/route';
import * as claimRoute from '@/app/api/worker/claim/route';
import * as workerRoute from '@/app/api/worker/jobs/[id]/route';
import { job, sculpture, takedown, track, upload, user, VISIBILITIES } from '@/server/schema';
import { storageUse } from '@/server/moderation';
import { findSculpture, listPublic } from '@/server/sculptures';
import { asWorker, call, finishedPiece, member, person, withServer, waitingTrack } from './setup';

describe('access', () => {
  const server = withServer();
  let owner: Awaited<ReturnType<typeof member>>;
  let other: typeof owner;
  let admin: typeof owner;
  beforeAll(async () => {
    owner = await member(server.db, 'owner');
    other = await member(server.db, 'other');
    admin = await member(server.db, 'admin');
  });

  /** Every way to read a finished piece by its id. */
  const read = async (id: string, cookie?: string) => {
    const params = { id };
    const [analysis, audio] = await Promise.all([
      call(analysisRoute.GET, 'GET', { cookie, params }),
      call(audioRoute.GET, 'GET', { cookie, params }),
    ]);
    return [analysis.status, audio.status];
  };

  it('answers "not found" about private pieces, to strangers and admins, on every route', async () => {
    const id = await finishedPiece(server.db, owner.id, 'private');
    const params = { id };
    for (const cookie of [undefined, other.cookie, admin.cookie]) {
      expect(await read(id, cookie)).toEqual([404, 404]);
      const report = { reason: 'spam', details: '' };
      expect((await call(playsRoute.POST, 'POST', { cookie, params })).status).toBe(404);
      expect((await call(reportRoute.POST, 'POST', { cookie, params, body: report })).status).toBe(
        404,
      );
    }
    for (const { cookie } of [other, admin]) {
      const change = { visibility: 'public' };
      expect((await call(pieceRoute.PATCH, 'PATCH', { cookie, params, body: change })).status).toBe(
        404,
      );
      expect((await call(pieceRoute.DELETE, 'DELETE', { cookie, params })).status).toBe(404);
      expect((await call(progressRoute.GET, 'GET', { cookie, params })).status).toBe(404);
    }
    // The same words as for a piece that never existed.
    const real = await call(analysisRoute.GET, 'GET', { params });
    const invented = await call(analysisRoute.GET, 'GET', { params: { id: 'AAAAAAAAAAAAAAAA' } });
    expect(real.data).toEqual(invented.data);
    expect(await read(id, owner.cookie)).toEqual([200, 302]);
  });

  it('lets anyone with the link open unlisted pieces, but lists only public ones', async () => {
    const unlisted = await finishedPiece(server.db, owner.id, 'unlisted');
    const open = await finishedPiece(server.db, owner.id, 'public');
    expect(await read(unlisted)).toEqual([200, 302]);
    expect(await read(open)).toEqual([200, 302]);
    const listed = (await listPublic(server.db)).map(({ id }) => id);
    expect(listed).toContain(open);
    expect(listed).not.toContain(unlisted);
  });

  it('never lists or opens a piece that should be hidden, whatever its state', async () => {
    const { db } = server;
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          visibility: fc.constantFrom(...VISIBILITIES),
          removed: fc.boolean(),
          closed: fc.boolean(),
          measured: fc.boolean(),
        }),
        async ({ visibility, removed, closed, measured }) => {
          const ownerId = await person(db);
          const id = await finishedPiece(db, ownerId, visibility);
          await db
            .update(sculpture)
            .set({ removedAt: removed ? new Date() : null, ...(!measured && { analysisId: null }) })
            .where(eq(sculpture.id, id));
          if (closed)
            await db.update(user).set({ suspendedAt: new Date() }).where(eq(user.id, ownerId));
          const standing = measured && !removed && !closed;
          const listed = (await listPublic(db, { most: 1000 })).some((piece) => piece.id === id);
          const opens = await findSculpture(db, id, { id: other.id }).then(
            () => true,
            () => false,
          );
          expect(listed).toBe(standing && visibility === 'public');
          expect(opens).toBe(standing && visibility !== 'private');
        },
      ),
      { numRuns: 60 },
    );
  });

  it('refuses changes from another site, without a session, or with unknown fields', async () => {
    const id = await finishedPiece(server.db, owner.id, 'private');
    const patch = (more: object, body: object = { title: 'New' }) =>
      call(pieceRoute.PATCH, 'PATCH', { cookie: owner.cookie, params: { id }, body, ...more });
    expect((await patch({ origin: 'https://evil.example' })).status).toBe(403);
    expect((await patch({ origin: null })).status).toBe(403);
    expect((await patch({ cookie: undefined })).status).toBe(401);
    expect((await patch({}, { ownerId: other.id })).status).toBe(400);
    expect((await patch({})).status).toBe(204);
  });

  it('counts a play once an hour for each visitor, and never the owner', async () => {
    const id = await finishedPiece(server.db, owner.id, 'unlisted');
    const play = (more: object) => call(playsRoute.POST, 'POST', { params: { id }, ...more });
    for (const cookie of [owner.cookie, other.cookie, other.cookie, undefined, undefined]) {
      expect((await play({ cookie })).status).toBe(204);
    }
    const [piece] = await server.db.select().from(sculpture).where(eq(sculpture.id, id));
    expect(piece!.plays).toBe(2);
  });

  it('cannot be published before it has been measured', async () => {
    const { sculptureId } = await waitingTrack(server.db, owner.id);
    const { status } = await call(pieceRoute.PATCH, 'PATCH', {
      cookie: owner.cookie,
      params: { id: sculptureId },
      body: { visibility: 'public' },
    });
    expect(status).toBe(409);
  });

  it('keeps the worker routes closed without the token', async () => {
    const body = { worker: 'x' };
    expect((await call(claimRoute.POST, 'POST', { cookie: admin.cookie, body })).status).toBe(401);
    const wrong = { origin: null, headers: { authorization: 'Bearer wrong' } };
    expect((await call(claimRoute.POST, 'POST', { ...wrong, body })).status).toBe(401);
    expect((await call(claimRoute.POST, 'POST', { ...asWorker, body })).status).toBe(200);
    const nonsense = { kind: 'finish', attemptId: 'x', analysis: { hello: 1 } };
    const report = await call(workerRoute.POST, 'POST', {
      ...asWorker,
      params: { id: 'x' },
      body: nonsense,
    });
    expect(report.status).toBe(400);
  });

  it('stops counting politely after too many tries', async () => {
    const body = { link: 'x', name: 'x', email: 'x@example.com', work: 'x', honest: true };
    const from = { headers: { 'x-forwarded-for': '203.0.113.9' }, body };
    const answers = [];
    for (let i = 0; i < 11; i++) {
      answers.push((await call(takedownRoute.POST, 'POST', from)).status);
    }
    expect(answers).toEqual([...Array(10).fill(204), 429]);
  });

  describe('uploads', () => {
    let singer: typeof owner;
    beforeAll(async () => {
      singer = await member(server.db, 'singer');
    });

    const send = async (cookie: string, content: Buffer, fileName = 'My song.mp3') => {
      const { PUT } = await import('@/app/api/storage/[key]/route');
      const started = await call(uploadsRoute.POST, 'POST', {
        cookie,
        body: { fileName, bytes: content.length, ownsRights: true },
      });
      if (started.status !== 200) return started;
      const { id, links, partBytes } = started.data;
      const tags = [];
      for (const [i, link] of (links as string[]).entries()) {
        const part = content.subarray(i * partBytes, (i + 1) * partBytes);
        const key = new URL(link).pathname.split('/').at(-1)!;
        const request = new Request(link, { method: 'PUT', body: new Uint8Array(part) });
        const answer = await PUT(request, { params: Promise.resolve({ key }) });
        expect(answer.status).toBe(200);
        tags.push(answer.headers.get('etag'));
      }
      return call(uploadRoute.POST, 'POST', { cookie, params: { id }, body: { tags } });
    };

    it('takes a sound file in parts, serves it back in ranges and deletes it', async () => {
      const { GET } = await import('@/app/api/storage/[key]/route');
      const content = Buffer.alloc(12 * 1024 * 1024, 7);
      content.write('ID3');
      const done = await send(singer.cookie, content);
      expect(done.status).toBe(200);
      const params = { id: done.data.sculptureId };
      const [piece] = await server.db.select().from(sculpture).where(eq(sculpture.id, params.id));
      expect(piece).toMatchObject({ title: 'My song', visibility: 'private' });

      const { response } = await call(audioRoute.GET, 'GET', { cookie: singer.cookie, params });
      const link = response.headers.get('location')!;
      const context = {
        params: Promise.resolve({ key: new URL(link).pathname.split('/').at(-1)! }),
      };
      const part = await GET(new Request(link, { headers: { range: 'bytes=0-2' } }), context);
      expect(part.status).toBe(206);
      expect(await part.text()).toBe('ID3');
      const forged = link.replace(/expires=\d+/, 'expires=9999999999');
      expect((await GET(new Request(forged), context)).status).toBe(403);

      expect(
        (await call(pieceRoute.DELETE, 'DELETE', { cookie: singer.cookie, params })).status,
      ).toBe(204);
      expect((await GET(new Request(link), context)).status).toBe(404);
      expect(await server.db.select().from(track).where(eq(track.id, piece!.trackId))).toEqual([]);
    });

    it('judges a file by its bytes, not by its name', async () => {
      const page = Buffer.from('<html><script>alert(1)</script></html>');
      expect((await send(singer.cookie, page, 'song.mp3')).status).toBe(422);
    });

    it('needs the rights to be confirmed, and refuses large files and other people', async () => {
      const start = (body: object) =>
        call(uploadsRoute.POST, 'POST', { cookie: other.cookie, body });
      const good = { fileName: 'a.mp3', bytes: 10, ownsRights: true };
      expect((await start({ ...good, ownsRights: false })).status).toBe(400);
      expect((await start({ ...good, bytes: 41 * 1024 * 1024 })).status).toBe(400);
      const { data } = await start(good);
      const theirs = { cookie: singer.cookie, params: { id: data.id } };
      expect((await call(uploadRoute.GET, 'GET', theirs)).status).toBe(404);
    });

    it('gives new accounts a small daily limit', async () => {
      const { cookie } = await member(server.db, 'eager');
      const body = { fileName: 'a.mp3', bytes: 10, ownsRights: true };
      const answers = [];
      for (let i = 0; i < 6; i++) {
        answers.push((await call(uploadsRoute.POST, 'POST', { cookie, body })).status);
      }
      expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
    });
  });

  it('adds up storage, without uploads that have not arrived', async () => {
    const before = await storageUse(server.db);
    const id = await person(server.db);
    await waitingTrack(server.db, id);
    const { trackId } = await waitingTrack(server.db, id);
    await server.db.insert(upload).values({ trackId, storageId: 'local' });
    const after = await storageUse(server.db);
    expect(after.sounds.files - before.sounds.files).toBe(1);
    expect(after.sounds.bytes - before.sounds.bytes).toBe(1000);
    expect(after.waiting - before.waiting).toBe(1);
    expect(after.people.length).toBeLessThanOrEqual(5);
  });

  it('removes a piece after a takedown, and closes the account at the third', async () => {
    const { db } = server;
    const copier = await member(db, 'copier');
    const act = async (id: string, action: string, cookie = admin.cookie) =>
      (
        await call(adminRoute.POST, 'POST', {
          cookie,
          params: { kind: 'takedown', id },
          body: { action },
        })
      ).status;
    const safe = await finishedPiece(db, copier.id, 'public');
    for (let i = 1; i <= 3; i++) {
      const id = await finishedPiece(db, copier.id, 'public');
      const link = `http://localhost:3100/s/${id}`;
      const body = { link, name: 'A', email: 'a@example.com', work: 'Mine', honest: true };
      const headers = { 'x-forwarded-for': `203.0.113.${i + 20}` };
      expect((await call(takedownRoute.POST, 'POST', { body, headers })).status).toBe(204);
      const [request] = await db.select().from(takedown).where(eq(takedown.sculptureId, id));
      expect(await act(request!.id, 'accept', other.cookie)).toBe(404);
      expect(await read(id)).toEqual([200, 302]);
      expect(await act(request!.id, 'accept')).toBe(204);
      expect(await act(request!.id, 'accept')).toBe(404);
      expect(await read(id)).toEqual([404, 404]);
      expect(await read(safe)).toEqual(i < 3 ? [200, 302] : [404, 404]);
      const publish = { cookie: copier.cookie, params: { id }, body: { visibility: 'public' } };
      expect((await call(pieceRoute.PATCH, 'PATCH', publish)).status).toBe(409);
    }
    const body = { fileName: 'a.mp3', bytes: 10, ownsRights: true };
    expect((await call(uploadsRoute.POST, 'POST', { cookie: copier.cookie, body })).status).toBe(
      403,
    );
  });

  it('exports only your own data, and deletes everything with the account', async () => {
    const { db } = server;
    const leaver = await member(db, 'leaver');
    const id = await finishedPiece(db, leaver.id, 'public');
    const { data } = await call(exportRoute.GET, 'GET', { cookie: leaver.cookie });
    expect(data.profile.email).toBe('leaver@example.com');
    expect(data.sculptures.map((piece: { id: string }) => piece.id)).toEqual([id]);

    const { getAuth } = await import('@/server/auth');
    const auth = await getAuth();
    await auth.api.deleteUser({
      body: { password: leaver.password },
      headers: new Headers({ cookie: leaver.cookie }),
    });
    expect(await read(id)).toEqual([404, 404]);
    expect(await db.select().from(job).where(eq(job.ownerId, leaver.id))).toEqual([]);
  });
});
