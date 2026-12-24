import { DurableObject } from 'cloudflare:workers';
import {
  CLOSED,
  ROOM_PROTOCOL,
  type FromRoom,
  type Person,
  type RoomView,
} from '@resonance/shared/room';
import { messageShape, readTicket, type TicketOf } from '@resonance/shared/tickets';
import type { Env } from './index';
import {
  arrive,
  change,
  command,
  depart,
  emptyRoom,
  GRACE,
  passOn,
  withdraw,
  type Room,
} from './state';

/** Kept with each connection, also while the room sleeps. */
interface Visitor extends Person {
  room: string;
  joined: number;
}

const MOST_PEOPLE = 30;
/** Tabs of the same person. The oldest one is closed. */
const MOST_TABS = 3;
const MOST_CHARACTERS = 2000;
/** Messages each connection may send at once, and regains each second. */
const BURST = 40;
const REFILL = 12;
/** One person's light can pulse this often, in milliseconds. */
const PULSE = 400;
/** Browsers ping every 4 seconds. Those that play nothing slow down in background tabs. */
const SILENT = { playing: 20_000, waiting: 75_000 };
const LOOK = 10_000;
/** An empty room is forgotten after this. */
const FORGET = 60 * 60 * 1000;

/** One room: its clock, its music and who is there. */
export class ListeningRoom extends DurableObject<Env> {
  private room: Room = emptyRoom();
  /** Lost when the room sleeps, which only happens when everyone is silent. */
  private heard = new Map<WebSocket, { last: number; left: number }>();
  private pulsed = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>('room')) ?? this.room;
    });
  }

  /** Comes from index.ts, which has checked the ticket. */
  override async fetch(request: Request): Promise<Response> {
    const ticket = JSON.parse(
      decodeURIComponent(request.headers.get('visitor')!),
    ) as TicketOf<'enter'>;
    const { 0: client, 1: server } = new WebSocketPair();
    const now = Date.now();
    const people = this.people();
    const known = people.some(({ who }) => who === ticket.who);
    if (!known && people.length >= MOST_PEOPLE) {
      // A browser can only read the reason from a connection that was opened. This one does not
      // belong to the room, and so is accepted without it.
      server.accept();
      server.close(CLOSED.full, 'full');
    } else {
      this.ctx.acceptWebSocket(server);
      const { who, name, room } = ticket;
      const tabs = this.open().filter((other) => this.visitor(other)?.who === who);
      const visitor: Visitor = { who, name, room, joined: now };
      server.serializeAttachment(visitor);
      if (tabs.length >= MOST_TABS) tabs[0]!.close(CLOSED.elsewhere, 'elsewhere');
      await this.save(arrive(this.room, ticket));
      this.tell(this.view());
    }
    const headers = { 'sec-websocket-protocol': ROOM_PROTOCOL };
    return new Response(null, { status: 101, webSocket: client, headers });
  }

  override async webSocketMessage(socket: WebSocket, given: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    const visitor = this.visitor(socket);
    if (!visitor || socket.readyState !== WebSocket.OPEN) return;
    if (typeof given !== 'string' || given.length > MOST_CHARACTERS) {
      return this.end(socket, 1009, 'too large');
    }
    const heard = this.heard.get(socket) ?? { last: now, left: BURST };
    heard.left = Math.min(BURST, heard.left + ((now - heard.last) / 1000) * REFILL) - 1;
    heard.last = now;
    this.heard.set(socket, heard);
    if (heard.left < 0) return this.end(socket, 1008, 'too many messages');

    let data: unknown;
    try {
      data = JSON.parse(given);
    } catch {
      return this.end(socket, 1007, 'not understood');
    }
    const result = messageShape.safeParse(data);
    if (!result.success) return this.end(socket, 1007, 'not understood');
    const message = result.data;
    const { who } = visitor;
    switch (message.t) {
      case 'ping':
        return this.send(socket, { t: 'pong', at: message.at, now });
      case 'pulse':
        if (now - (this.pulsed.get(who) ?? 0) < PULSE) return;
        this.pulsed.set(who, now);
        return this.tell({ t: 'pulse', who });
      case 'leave':
        return this.end(socket, 1000, 'goodbye', true);
      case 'piece': {
        const { ROOMS_SECRET } = this.env;
        const ticket = await readTicket(ROOMS_SECRET, message.ticket, 'piece', visitor.room, now);
        if (ticket) await this.update(change(this.room, who, ticket, Date.now()));
        return;
      }
      default:
        return this.update(command(this.room, who, message, this.people(), now));
    }
  }

  override async webSocketClose(socket: WebSocket): Promise<void> {
    await this.gone(socket, false);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    await this.gone(socket, false);
  }

  /** Called by the site when a piece may no longer be heard by others. */
  async withdraw(piece: string, made: number): Promise<void> {
    await this.update(withdraw(this.room, piece, made, Date.now()));
  }

  /** The one clock for everything that has to happen later. */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const sockets = this.open();
    if (!sockets.length && this.room.host === null) {
      await this.ctx.storage.deleteAll();
      this.room = emptyRoom();
      return;
    }
    const limit = this.room.playback.playing ? SILENT.playing : SILENT.waiting;
    for (const socket of sockets) {
      const heard = this.heard.get(socket);
      // Not heard since the room last slept: the time starts now.
      if (!heard) this.heard.set(socket, { last: now, left: BURST });
      else if (now - heard.last > limit) await this.end(socket, 1001, 'silent');
    }
    await this.update(passOn(this.room, this.people(), now));
    await this.plan();
  }

  private open = () =>
    this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);

  private visitor = (socket: WebSocket) => socket.deserializeAttachment() as Visitor | null;

  /** Each person once, however many tabs they have, in order of arrival. */
  private people(): Person[] {
    const found = new Map<string, Visitor>();
    for (const socket of this.open()) {
      const visitor = this.visitor(socket);
      const known = visitor && found.get(visitor.who);
      if (visitor && !(known && known.joined <= visitor.joined)) found.set(visitor.who, visitor);
    }
    return [...found.values()]
      .sort((a, b) => a.joined - b.joined || (a.who < b.who ? -1 : 1))
      .map(({ who, name }) => ({ who, name }));
  }

  private view(): FromRoom {
    const { playback, host } = this.room;
    const room: RoomView = { playback, host, people: this.people() };
    return { t: 'room', room };
  }

  private send(socket: WebSocket, message: FromRoom): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // It closed a moment ago. Its close event follows.
    }
  }

  private tell(message: FromRoom): void {
    for (const socket of this.open()) this.send(socket, message);
  }

  private async save(next: Room): Promise<void> {
    this.room = next;
    await this.ctx.storage.put('room', next);
    await this.plan();
  }

  /** Tells everyone, if something really changed. */
  private async update(next: Room): Promise<void> {
    if (next === this.room) return;
    await this.save(next);
    this.tell(this.view());
  }

  private async plan(): Promise<void> {
    const now = Date.now();
    const { host, hostLeft } = this.room;
    let next = now + (this.open().length ? LOOK : FORGET);
    if (host !== null && hostLeft !== null) next = Math.min(next, hostLeft + GRACE);
    await this.ctx.storage.setAlarm(Math.max(now, next));
  }

  private async end(socket: WebSocket, code: number, why: string, goodbye = false) {
    socket.close(code, why);
    await this.gone(socket, goodbye);
  }

  private async gone(socket: WebSocket, goodbye: boolean): Promise<void> {
    const visitor = this.visitor(socket);
    if (!visitor) return;
    // So that this happens once, although we closed it and its close event follows.
    socket.serializeAttachment(null);
    this.heard.delete(socket);
    await this.save(depart(this.room, visitor.who, this.people(), goodbye, Date.now()));
    this.tell(this.view());
  }
}
