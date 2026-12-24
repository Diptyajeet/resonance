import {
  CLOSED,
  ROOM_PROTOCOL,
  type FromRoom,
  type RoomView,
  type ToRoom,
} from '@resonance/shared/room';
import { Refused, send } from '@/lib/api';
import { RoomClock } from './clock';

export type Status =
  | 'outside'
  | 'connecting'
  | 'inside'
  /** Lost, and being tried again. The music goes on meanwhile. */
  | 'lost'
  | 'full'
  | 'elsewhere'
  | 'gone';

export interface Snapshot {
  status: Status;
  room: RoomView | null;
  /** Who this visitor is in the room. */
  me: string | null;
  /** Failed tries in a row. */
  failures: number;
}

interface Entry {
  url: string;
  ticket: string;
  who: string;
}

/** A few quick questions find the room's clock. After that, one now and then keeps it right. */
const FIRST_PINGS = 8;
const QUICK = 60;
const CALM = 4000;
/** Without an answer for this long, the connection is dead even if nobody said so. */
const DEAD = 12_000;
const LONGEST_WAIT = 15_000;

/** This visitor's line into a listening room. It comes back by itself when it breaks. */
export class RoomConnection {
  readonly clock = new RoomClock();
  /** When each person's light last pulsed, by `performance.now()`. */
  readonly pulses = new Map<string, number>();
  private snapshot: Snapshot = { status: 'outside', room: null, me: null, failures: 0 };
  private listeners = new Set<() => void>();
  private socket?: WebSocket;
  private pinging?: ReturnType<typeof setTimeout>;
  private retry?: ReturnType<typeof setTimeout>;
  /** When the first question left that has no answer yet. */
  private waiting: number | null = null;
  /** Counts attempts, so that an old one cannot disturb a newer one. */
  private attempt = 0;

  constructor(readonly id: string) {}

  getSnapshot = (): Snapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(changes: Partial<Snapshot> = {}): void {
    this.snapshot = { ...this.snapshot, ...changes };
    for (const listener of this.listeners) listener();
  }

  get leads(): boolean {
    const { room, me } = this.snapshot;
    return !!room && room.host === me;
  }

  enter(): void {
    window.addEventListener('online', this.now);
    this.update({ status: 'connecting' });
    void this.open();
  }

  /** Does not wait for the next try. */
  private now = (): void => {
    if (this.snapshot.status !== 'lost') return;
    this.update({ failures: 0 });
    void this.open();
  };

  private async open(): Promise<void> {
    const attempt = ++this.attempt;
    clearTimeout(this.retry);
    let entry: Entry;
    try {
      entry = await send<Entry>('POST', `/api/rooms/${this.id}/enter`);
    } catch (error) {
      if (attempt !== this.attempt) return;
      if (error instanceof Refused && error.status === 404) this.stop('gone');
      else this.again();
      return;
    }
    if (attempt !== this.attempt) return;
    const socket = new WebSocket(entry.url, [ROOM_PROTOCOL, entry.ticket]);
    this.socket = socket;
    socket.onopen = () => {
      this.clock.forget();
      this.waiting = null;
      this.ping(FIRST_PINGS);
    };
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      if (attempt === this.attempt) this.hear(JSON.parse(data) as FromRoom, entry.who);
    };
    socket.onclose = ({ code }) => {
      if (attempt !== this.attempt) return;
      if (code === CLOSED.full) this.stop('full');
      else if (code === CLOSED.elsewhere) this.stop('elsewhere');
      else this.again();
    };
  }

  private hear(message: FromRoom, me: string): void {
    if (message.t === 'pong') {
      this.waiting = null;
      this.clock.add(message.at, message.now);
    } else if (message.t === 'pulse') {
      this.pulses.set(message.who, performance.now());
      this.update();
    } else {
      this.update({ status: 'inside', room: message.room, me, failures: 0 });
    }
  }

  private ping(quick: number): void {
    clearTimeout(this.pinging);
    const now = performance.now();
    // Not simply the time since the last answer: hidden tabs may ask only once a minute.
    if (this.waiting !== null && now - this.waiting > DEAD) {
      this.again();
      return;
    }
    this.waiting ??= now;
    this.say({ t: 'ping', at: now });
    this.pinging = setTimeout(() => this.ping(quick - 1), quick > 1 ? QUICK : CALM);
  }

  /** Tries again after a while, longer each time. The chance in it keeps a crowd apart. */
  private again(): void {
    this.hangUp();
    const { room, failures } = this.snapshot;
    this.update({ status: room ? 'lost' : 'connecting', failures: failures + 1 });
    const wait = Math.min(LONGEST_WAIT, 500 * 2 ** failures) * (0.6 + Math.random() * 0.4);
    this.retry = setTimeout(() => void this.open(), wait);
  }

  private hangUp(): void {
    this.attempt += 1;
    clearTimeout(this.pinging);
    clearTimeout(this.retry);
    this.socket?.close();
    this.socket = undefined;
  }

  private stop(status: Status): void {
    this.hangUp();
    window.removeEventListener('online', this.now);
    this.update({ status, room: null });
  }

  /** Whether it could be said at all. */
  say(message: ToRoom): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  leave(): void {
    this.say({ t: 'leave' });
    this.stop('outside');
  }

  /** The page is going away. The room keeps a host's place for a moment, as after a reload. */
  dispose(): void {
    this.stop('outside');
    this.listeners.clear();
  }
}
