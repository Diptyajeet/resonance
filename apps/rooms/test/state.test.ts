import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { positionAt, type Person } from '@resonance/shared/room';
import {
  arrive,
  change,
  command,
  depart,
  emptyRoom,
  GRACE,
  LEAD,
  passOn,
  withdraw,
  type Room,
} from '../src/state';

const piece = { id: 'song', duration: 60 };
const person = (who: string): Person => ({ who, name: who });
const ticket = (who: string, more = {}) => ({ who, maker: false, piece, made: 1, ...more });
const start = () => arrive(emptyRoom(), ticket('ada', { maker: true }));
const crowd = [person('ada'), person('ben'), person('cy')];

describe('playback', () => {
  it('starts slightly later, so that everyone can start together', () => {
    const room = command(start(), 'ada', { t: 'play' }, crowd, 1000);
    expect(positionAt(room.playback, 1000 + LEAD)).toBe(0);
    expect(positionAt(room.playback, 1000 + LEAD + 2500)).toBe(2.5);
  });

  it('goes on from the same place after a pause, and from the start after the end', () => {
    let room = command(start(), 'ada', { t: 'play' }, crowd, 0);
    room = command(room, 'ada', { t: 'pause' }, crowd, LEAD + 9000);
    expect(positionAt(room.playback, 99_000)).toBe(9);
    room = command(room, 'ada', { t: 'play' }, crowd, 100_000);
    expect(positionAt(room.playback, 100_000 + LEAD + 1000)).toBe(10);
    room = command(room, 'ada', { t: 'play' }, crowd, 900_000);
    expect(positionAt(room.playback, 900_000 + LEAD)).toBe(0);
  });

  it('stops when the piece is withdrawn, and refuses tickets from before that', () => {
    const room = withdraw(start(), 'song', 50, 2000);
    expect(room.playback.piece).toBeNull();
    expect(change(room, 'ada', { piece, made: 49 }, 2001)).toBe(room);
    expect(arrive(room, ticket('ben', { made: 50 })).playback.piece).toBeNull();
    // Shared again later.
    expect(change(room, 'ada', { piece, made: 51 }, 2002).playback.piece).toEqual(piece);
  });
});

describe('control', () => {
  it('belongs to the maker on arrival, also when a friend was faster', () => {
    const early = arrive(emptyRoom(), ticket('ben'));
    expect(early.host).toBe('ben');
    expect(arrive(early, ticket('ada', { maker: true })).host).toBe('ada');
  });

  it('stays with someone who reloads the page', () => {
    let room = depart(start(), 'ada', [person('ben')], false, 1000);
    expect(room.host).toBe('ada');
    room = arrive(room, ticket('ada'));
    expect(passOn(room, crowd, 1000 + GRACE * 2).host).toBe('ada');
  });

  it('passes to whoever has been there longest, at once after a goodbye', () => {
    const rest = [person('ben'), person('cy')];
    expect(depart(start(), 'ada', rest, true, 1000).host).toBe('ben');
    const waiting = depart(start(), 'ada', rest, false, 1000);
    expect(passOn(waiting, rest, 1000 + GRACE - 1).host).toBe('ada');
    expect(passOn(waiting, rest, 1000 + GRACE).host).toBe('ben');
  });

  it('is not taken back by a maker who gave it away', () => {
    const room = command(start(), 'ada', { t: 'give', who: 'cy' }, crowd, 0);
    expect(arrive(room, ticket('ada', { maker: true })).host).toBe('cy');
  });
});

/** Any order of events, however unlikely. */
const event = fc.record({
  who: fc.constantFrom('ada', 'ben', 'cy', 'dee'),
  after: fc.integer({ min: 0, max: 20_000 }),
  what: fc.oneof(
    fc.constantFrom('come', 'go', 'goodbye', 'play', 'pause', 'withdraw', 'change'),
    fc.record({ to: fc.double({ min: 0, max: 100, noNaN: true }) }),
    fc.record({ give: fc.constantFrom('ada', 'ben', 'cy', 'dee') }),
  ),
});

describe('whatever happens', () => {
  it('someone present is in control, others change nothing, and time stays inside the piece', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 60 }), (events) => {
        let now = 1_000_000;
        let room: Room = emptyRoom();
        let people: Person[] = [];
        for (const { who, after, what } of events) {
          now += after;
          room = passOn(room, people, now);
          const here = people.some((one) => one.who === who);
          const before = room;
          if (what === 'come') {
            room = arrive(room, ticket(who, { maker: who === 'ada', made: now }));
            if (!here) people = [...people, person(who)];
          } else if (what === 'withdraw') {
            room = withdraw(room, 'song', now, now);
          } else if (here) {
            if (what === 'go' || what === 'goodbye') {
              people = people.filter((one) => one.who !== who);
              room = depart(room, who, people, what === 'goodbye', now);
            } else {
              if (what === 'change') room = change(room, who, { piece, made: now }, now);
              else if (what === 'play' || what === 'pause') {
                room = command(room, who, { t: what }, people, now);
              } else if (typeof what === 'object' && 'to' in what) {
                room = command(room, who, { t: 'seek', to: what.to }, people, now);
              } else if (typeof what === 'object') {
                room = command(room, who, { t: 'give', who: what.give }, people, now);
              }
              if (who !== before.host) expect(room).toBe(before);
            }
          }
          for (const at of [now, now + 5000, now + 500_000]) {
            const position = positionAt(room.playback, at);
            expect(position).toBeGreaterThanOrEqual(0);
            expect(position).toBeLessThanOrEqual(piece.duration);
          }
          const settled = passOn(room, people, now + GRACE);
          if (people.length) expect(people.map((one) => one.who)).toContain(settled.host);
          else expect([settled.host, settled.playback.playing]).toEqual([null, false]);
        }
      }),
      { numRuns: 400 },
    );
  });
});
