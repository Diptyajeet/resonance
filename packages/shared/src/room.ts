/** What a listening room tells browsers. Used by the room service and by the site. */

export interface RoomPiece {
  id: string;
  /** In seconds. */
  duration: number;
}

export interface Playback {
  piece: RoomPiece | null;
  playing: boolean;
  /** Position in the track, in seconds, at the moment `since`. */
  at: number;
  /** The room's own clock, in milliseconds. Can lie slightly ahead, so that all start together. */
  since: number;
}

export interface Person {
  who: string;
  name: string;
}

/** Everything about a room. Always sent whole, so nobody who reconnects has missed anything. */
export interface RoomView {
  playback: Playback;
  /** Who is in control. Null only when nobody is there. */
  host: string | null;
  /** In order of arrival. */
  people: Person[];
}

export type FromRoom =
  | { t: 'room'; room: RoomView }
  | { t: 'pulse'; who: string }
  /** `at` comes back as it was sent. `now` is the room's clock. */
  | { t: 'pong'; at: number; now: number };

export type ToRoom =
  | { t: 'ping'; at: number }
  | { t: 'play' }
  | { t: 'pause' }
  | { t: 'seek'; to: number }
  /** A ticket from the site, which decides what may be played. */
  | { t: 'piece'; ticket: string }
  | { t: 'give'; who: string }
  | { t: 'pulse' }
  | { t: 'leave' };

/** Name of the WebSocket protocol. The entry ticket travels beside it, so it is in no address. */
export const ROOM_PROTOCOL = 'resonance';

/** Why the room ended a connection. Browsers do not come back after these. */
export const CLOSED = { full: 4001, elsewhere: 4002 };

/** Where the music is at this moment of the room's clock, in seconds. */
export function positionAt({ piece, playing, at, since }: Playback, now: number): number {
  if (!piece) return 0;
  const gone = playing ? Math.max(0, now - since) / 1000 : 0;
  return Math.min(piece.duration, at + gone);
}
