// The real service in Cloudflare's local runtime, with real WebSockets.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { CLOSED, ROOM_PROTOCOL, type FromRoom, type RoomView } from '@resonance/shared/room';
import { signTicket, type Ticket } from '@resonance/shared/tickets';
import { roomService } from '../serve.mjs';

const SECRET = 'only-for-tests';
const SITE = 'http://localhost:3100';
const piece = { id: 'song', duration: 60 };
const folder = mkdtempSync(join(tmpdir(), 'resonance-rooms-'));
let port = 0;
let service: ChildProcess;
let output = '';

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port: found } = server.address() as AddressInfo;
      server.close(() => done(found));
    });
  });

beforeAll(async () => {
  port = await freePort();
  const { command, args, cwd, env } = roomService({ port, secret: SECRET, site: SITE, folder });
  service = spawn(command, args, { cwd, env: { ...process.env, ...env } });
  for (const stream of [service.stdout, service.stderr]) {
    stream!.on('data', (text) => (output += String(text)));
  }
  await vi.waitFor(
    async () => {
      if (service.exitCode !== null) throw new Error(output);
      expect((await fetch(`http://127.0.0.1:${port}/health`)).ok).toBe(true);
    },
    { timeout: 60_000, interval: 200 },
  );
}, 70_000);

afterAll(async () => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${service.pid}`, '/T', '/F']);
  else service.kill();
  // Windows lets go of the files a moment after the program has ended.
  await vi.waitFor(() => rmSync(folder, { recursive: true, force: true }), 10_000);
});

const ticketFor = (room: string, who: string, more: Partial<Ticket> = {}) =>
  signTicket(SECRET, {
    ...{ k: 'enter', room, who, name: who, maker: false, piece },
    ...{ made: Date.now(), ends: Date.now() + 60_000 },
    ...more,
  } as Ticket);

const connect = (room: string, ticket: string, origin = SITE) =>
  new WebSocket(`ws://127.0.0.1:${port}/rooms/${room}`, {
    protocols: [ROOM_PROTOCOL, ticket],
    headers: { origin },
  } as never);

/** Someone in a room, who remembers everything that was said. */
async function visitor(room: string, who: string, more: Partial<Ticket> = {}) {
  const socket = connect(room, await ticketFor(room, who, more));
  const said: FromRoom[] = [];
  let closed: number | null = null;
  socket.addEventListener('message', ({ data }) => said.push(JSON.parse(String(data))));
  socket.addEventListener('close', ({ code }) => (closed = code));
  const view = () =>
    said.findLast((message) => message.t === 'room')?.room ?? ({} as Partial<RoomView>);
  const until = (check: () => void, timeout = 5000) => vi.waitFor(check, { timeout, interval: 20 });
  const say = (message: unknown) =>
    socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  await until(() => expect(closed !== null || !!view().people).toBe(true));
  return { socket, said, say, view, until, closed: () => closed };
}

const names = ({ people }: Partial<RoomView>) => people?.map(({ who }) => who);

it('lets nobody in without a valid ticket from the site itself', async () => {
  const refused = async (ticket: string, origin?: string) => {
    const socket = connect('door', ticket, origin);
    return new Promise((done) => {
      socket.addEventListener('open', () => done(false));
      socket.addEventListener('error', () => done(true));
    });
  };
  const good = await ticketFor('door', 'ada');
  expect(await refused('nothing')).toBe(true);
  expect(await refused(`${good.slice(0, -4)}AAAA`)).toBe(true);
  expect(await refused(await ticketFor('elsewhere', 'ada'))).toBe(true);
  expect(await refused(await ticketFor('door', 'ada', { ends: Date.now() - 1 }))).toBe(true);
  expect(await refused(good, 'https://evil.example')).toBe(true);
  expect(await refused(good)).toBe(false);
});

it('shares playback, and listens only to the host', async () => {
  const ada = await visitor('play', 'ada', { maker: true });
  const ben = await visitor('play', 'ben');
  expect(names(ben.view())).toEqual(['ada', 'ben']);
  expect(ben.view().host).toBe('ada');
  ben.say({ t: 'play' });
  ada.say({ t: 'seek', to: 12 });
  await ben.until(() => expect(ben.view().playback?.at).toBe(12));
  expect(ben.view().playback?.playing).toBe(false);
  ada.say({ t: 'play' });
  await ben.until(() => expect(ben.view().playback?.playing).toBe(true));
  expect(ben.view()).toEqual(ada.view());
  ben.say({ t: 'pulse' });
  await ada.until(() => expect(ada.said).toContainEqual({ t: 'pulse', who: 'ben' }));
  ben.say({ t: 'ping', at: 7 });
  await ben.until(() =>
    expect(ben.said).toContainEqual({ t: 'pong', at: 7, now: expect.any(Number) }),
  );
});

it('hands control on: at once after a goodbye, and later when a connection breaks', async () => {
  const ada = await visitor('leave', 'ada', { maker: true });
  const ben = await visitor('leave', 'ben');
  const cy = await visitor('leave', 'cy');
  ada.say({ t: 'leave' });
  await cy.until(() => expect(cy.view().host).toBe('ben'));
  expect(names(cy.view())).toEqual(['ben', 'cy']);
  ben.socket.close();
  await cy.until(() => expect(names(cy.view())).toEqual(['cy']));
  expect(cy.view().host).toBe('ben');
  await cy.until(() => expect(cy.view().host).toBe('cy'), 14_000);
}, 25_000);

it('keeps control with someone who comes straight back, and counts tabs once', async () => {
  const ada = await visitor('reload', 'ada', { maker: true });
  const ben = await visitor('reload', 'ben');
  ada.socket.close();
  await ben.until(() => expect(names(ben.view())).toEqual(['ben']));
  const again = await visitor('reload', 'ada');
  await visitor('reload', 'ada');
  await ben.until(() => expect(names(ben.view())).toEqual(['ben', 'ada']));
  expect(again.view().host).toBe('ada');
});

it('plays only what the site allows, and stops what it withdraws', async () => {
  const ada = await visitor('piece', 'ada', { maker: true });
  const other = { id: 'other', duration: 30 };
  const made = Date.now();
  const offer = (room: string) => ticketFor(room, '', { k: 'piece', piece: other } as never);
  const signed = await signTicket(SECRET, {
    ...{ k: 'piece', room: 'piece', piece: other },
    ...{ made, ends: made + 60_000 },
  } as Ticket);
  ada.say({ t: 'piece', ticket: 'made.up' });
  ada.say({ t: 'piece', ticket: await offer('elsewhere') });
  ada.say({ t: 'piece', ticket: signed });
  await ada.until(() => expect(ada.view().playback?.piece).toEqual(other));
  const withdraw = async (secret: string) =>
    fetch(`http://127.0.0.1:${port}/rooms/piece/withdraw`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await signTicket(secret, {
          ...{ k: 'withdraw', room: 'piece', piece: 'other' },
          ...{ made: made + 1, ends: made + 60_000 },
        } as Ticket)}`,
      },
    });
  expect((await withdraw('guess')).status).toBe(401);
  expect(ada.view().playback?.piece).toEqual(other);
  expect((await withdraw(SECRET)).status).toBe(204);
  await ada.until(() => expect(ada.view().playback?.piece).toBeNull());
  ada.say({ t: 'piece', ticket: signed });
  ada.say({ t: 'ping', at: 1 });
  await ada.until(() => expect(ada.said.at(-1)?.t).toBe('pong'));
  expect(ada.view().playback?.piece).toBeNull();
});

it('ends connections that send nonsense, too much or too often', async () => {
  const wrong = [
    ['nonsense', 1007],
    [JSON.stringify({ t: 'seek', to: 'soon' }), 1007],
    ['x'.repeat(5000), 1009],
  ] as const;
  for (const [text, code] of wrong) {
    const one = await visitor('strict', 'eve');
    one.say(text);
    await one.until(() => expect(one.closed()).toBe(code));
  }
  const loud = await visitor('strict', 'eve');
  for (let i = 0; i < 80; i++) loud.say({ t: 'pulse' });
  await loud.until(() => expect(loud.closed()).toBe(1008));
});

it('has room for 30 people', async () => {
  await Promise.all(Array.from({ length: 30 }, (_, i) => visitor('full', `guest${i}`)));
  const late = await visitor('full', 'late');
  expect(late.closed()).toBe(CLOSED.full);
  // Someone who is already in may still open a second tab.
  expect((await visitor('full', 'guest3')).closed()).toBeNull();
});
