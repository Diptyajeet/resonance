import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RoomClock } from '@/lib/together/clock';
import { steer } from '@/lib/together/steer';

describe('the clock of a room', () => {
  it('is right within half of the fastest trip, whatever the network does', () => {
    const trip = fc.record({
      there: fc.double({ min: 1, max: 400, noNaN: true }),
      back: fc.double({ min: 1, max: 400, noNaN: true }),
    });
    fc.assert(
      fc.property(
        fc.array(trip, { minLength: 1, maxLength: 12 }),
        fc.integer({ min: -1e9, max: 1e9 }),
        (trips, offset) => {
          let local = 0;
          const clock = new RoomClock(() => local);
          for (const { there, back } of trips) {
            const sent = local;
            local += there + back;
            clock.add(sent, sent + there + offset);
          }
          const totals = trips.map(({ there, back }) => there + back).sort((a, b) => a - b);
          const limit = totals[Math.min(totals.length, 5) - 1]! / 2;
          expect(Math.abs(clock.now() - (local + offset))).toBeLessThanOrEqual(limit + 1e-3);
        },
      ),
    );
  });

  it('follows a clock that drifts', () => {
    let local = 0;
    const clock = new RoomClock(() => local);
    // The room's clock gains a millisecond every five seconds.
    const room = () => local * 1.0002 + 5000;
    for (let i = 0; i < 300; i++) {
      const sent = local;
      const said = room();
      local += 4;
      clock.add(sent, said);
      local += 3996;
    }
    expect(Math.abs(clock.now() - room())).toBeLessThan(16);
  });
});

describe('steering', () => {
  it('ends within a few milliseconds from any difference, without going back and forth', () => {
    fc.assert(
      fc.property(fc.double({ min: -3, max: 3, noNaN: true }), (start) => {
        let ahead = start;
        let rate = 1;
        let jumps = 0;
        for (let t = 0; t < 12; t += 0.05) {
          const next = steer(ahead, rate);
          rate = next.rate;
          if (next.jump) {
            jumps += 1;
            // A jump lands close, but never exactly.
            ahead = -0.02;
          } else ahead += (rate - 1) * 0.05;
        }
        expect(jumps).toBeLessThanOrEqual(1);
        expect(Math.abs(ahead)).toBeLessThan(0.0085);
        expect(rate).toBe(1);
      }),
    );
  });

  it('never changes the speed by more than 3%', () => {
    fc.assert(
      fc.property(fc.double({ min: -9, max: 9, noNaN: true }), fc.boolean(), (ahead, busy) => {
        const { rate } = steer(ahead, busy ? 1.01 : 1);
        expect(Math.abs(rate - 1)).toBeLessThanOrEqual(0.03 + 1e-12);
      }),
    );
  });
});
