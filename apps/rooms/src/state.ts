import {
  positionAt,
  type Person,
  type Playback,
  type RoomPiece,
  type ToRoom,
} from '@resonance/shared/room';

/**
 * The rules of a room, without any network. Every function returns a new room, or the same one
 * if nothing changed. `now` is always the room's own clock, in milliseconds.
 */
export interface Room {
  playback: Playback;
  host: string | null;
  /** The maker gave control away on purpose, and so does not get it back by returning. */
  given: boolean;
  /** When the host's last connection ended. Long ago, if they said goodbye. */
  hostLeft: number | null;
  /** Pieces that were withdrawn, and when. Older tickets for them are worth nothing. */
  withdrawn: Record<string, number>;
}

export const emptyRoom = (): Room => ({
  playback: { piece: null, playing: false, at: 0, since: 0 },
  host: null,
  given: false,
  hostLeft: null,
  withdrawn: {},
});

/** Time for a message to reach everyone, so that all start at the same moment. */
export const LEAD = 350;
/** The same, when everyone has to load another track first. */
export const LOAD_LEAD = 2500;
/** Someone who reloads the page keeps control. */
export const GRACE = 8000;

const mayPlay = (room: Room, piece: RoomPiece, made: number) =>
  made > (room.withdrawn[piece.id] ?? -Infinity);

export function arrive(
  room: Room,
  visitor: { who: string; maker: boolean; piece: RoomPiece | null; made: number },
): Room {
  const { who, maker, piece, made } = visitor;
  const next = { ...room };
  if (!room.playback.piece && piece && mayPlay(room, piece, made)) {
    next.playback = { piece, playing: false, at: 0, since: 0 };
  }
  if (room.host === null || (maker && !room.given)) next.host = who;
  if (next.host === who) next.hostLeft = null;
  return next;
}

/** One of a person's connections ended. `people` are those who are still there. */
export function depart(
  room: Room,
  who: string,
  people: Person[],
  goodbye: boolean,
  now: number,
): Room {
  if (who !== room.host || people.some((person) => person.who === who)) return room;
  return passOn({ ...room, hostLeft: goodbye ? now - GRACE : now }, people, now);
}

/** Hands control to whoever has been there longest, once the host has been away long enough. */
export function passOn(room: Room, people: Person[], now: number): Room {
  const { host, hostLeft, playback } = room;
  if (host === null || hostLeft === null || now < hostLeft + GRACE) return room;
  if (people.length) return { ...room, host: people[0]!.who, hostLeft: null };
  // Nobody listens any more, so the music waits.
  const at = positionAt(playback, now);
  const rested = { ...playback, playing: false, at, since: now };
  return { ...room, host: null, given: false, hostLeft: null, playback: rested };
}

type Command = Extract<ToRoom, { t: 'play' | 'pause' | 'seek' | 'give' }>;

/** What the host asks for. From anyone else it changes nothing. */
export function command(
  room: Room,
  who: string,
  order: Command,
  people: Person[],
  now: number,
): Room {
  const { playback } = room;
  const { piece, playing } = playback;
  if (who !== room.host) return room;
  if (order.t === 'give') {
    const there = people.some((person) => person.who === order.who);
    return there && order.who !== who ? { ...room, host: order.who, given: true } : room;
  }
  if (!piece) return room;
  const here = positionAt(playback, now);
  switch (order.t) {
    case 'play': {
      const over = here >= piece.duration - 0.05;
      if (playing && !over) return room;
      const at = over ? 0 : here;
      return { ...room, playback: { piece, playing: true, at, since: now + LEAD } };
    }
    case 'pause':
      if (!playing) return room;
      return { ...room, playback: { piece, playing: false, at: here, since: now } };
    case 'seek': {
      const at = Math.min(order.to, piece.duration);
      return { ...room, playback: { piece, playing, at, since: now + (playing ? LEAD : 0) } };
    }
  }
}

/** Another piece, which the site has allowed. */
export function change(
  room: Room,
  who: string,
  { piece, made }: { piece: RoomPiece; made: number },
  now: number,
): Room {
  if (who !== room.host || !mayPlay(room, piece, made)) return room;
  const { playing } = room.playback;
  return { ...room, playback: { piece, playing, at: 0, since: now + (playing ? LOAD_LEAD : 0) } };
}

/** Its maker made it private, or it was removed. */
export function withdraw(room: Room, id: string, made: number, now: number): Room {
  const withdrawn = { ...room.withdrawn, [id]: Math.max(made, room.withdrawn[id] ?? 0) };
  if (room.playback.piece?.id !== id) return { ...room, withdrawn };
  return { ...room, withdrawn, playback: { piece: null, playing: false, at: 0, since: now } };
}
