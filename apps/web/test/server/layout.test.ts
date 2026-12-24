import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrange, CLOSEST, LONGEST_MOVE, placeFor, type Guest, type Place } from '@/server/layout';

const unit = (values: number[]) => {
  const length = Math.hypot(...values) || 1;
  return values.map((value) => value / length);
};
const vector = fc.array(fc.double({ min: -1, max: 1, noNaN: true }), {
  minLength: 6,
  maxLength: 6,
});
const people = (min: number, max: number) =>
  fc
    .array(vector, { minLength: min, maxLength: max })
    .map((list) => list.map((v, i): Guest => ({ id: `p${i}`, vector: unit(v), at: null })));
const gap = (a: Place, b: Place) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const settle = (guests: Guest[], plan: Map<string, Place>) =>
  guests.map((guest) => ({ ...guest, at: plan.get(guest.id)! }));

function expectRoom(plan: Map<string, Place>) {
  const all = [...plan.values()];
  for (let i = 0; i < all.length; i++) {
    for (let j = 0; j < i; j++) expect(gap(all[i]!, all[j]!)).toBeGreaterThan(CLOSEST - 1e-6);
  }
}

describe('floor plan', () => {
  it('always leaves room around every piece, and is repeatable', () => {
    fc.assert(
      fc.property(people(1, 60), (guests) => {
        const plan = arrange(guests);
        expect(plan.size).toBe(guests.length);
        expectRoom(plan);
        expect([...arrange(guests)]).toEqual([...plan]);
      }),
      { numRuns: 25 },
    );
  });

  it('keeps everyone nearly in place when others arrive', () => {
    fc.assert(
      fc.property(people(10, 60), fc.integer({ min: 1, max: 9 }), (guests, known) => {
        const before = settle(guests.slice(0, known), arrange(guests.slice(0, known)));
        const plan = arrange([...before, ...guests.slice(known)]);
        expectRoom(plan);
        for (const { id, at } of before) {
          expect(gap(at, plan.get(id)!)).toBeLessThanOrEqual(LONGEST_MOVE);
        }
      }),
      { numRuns: 25 },
    );
  });

  it('gives one newcomer a free place without moving anyone', () => {
    fc.assert(
      fc.property(people(2, 60), ([newcomer, ...rest]) => {
        const placed = settle(rest, arrange(rest));
        const at = placeFor(newcomer!.vector, placed);
        for (const other of placed) expect(gap(at, other.at)).toBeGreaterThanOrEqual(CLOSEST);
      }),
      { numRuns: 25 },
    );
  });

  it('puts related music together: groups are far tighter than chance', () => {
    const guests = Array.from({ length: 240 }, (_, i): Guest => {
      const group = i % 8;
      const wobble = (k: number) => Math.sin(i * 12.9 + k * 78.2) * 0.12;
      return {
        id: `p${i}`,
        vector: unit(Array.from({ length: 8 }, (_, k) => (k === group ? 1 : 0) + wobble(k))),
        at: null,
      };
    });
    const plan = arrange(guests);
    let same = 0;
    for (let i = 0; i < 240; i++) {
      const [closest] = guests
        .map((_, j) => j)
        .filter((j) => j !== i)
        .sort(
          (a, b) =>
            gap(plan.get(`p${i}`)!, plan.get(`p${a}`)!) -
            gap(plan.get(`p${i}`)!, plan.get(`p${b}`)!),
        );
      if (closest! % 8 === i % 8) same += 1;
    }
    // By chance it would be one in eight. It cannot be all of them: groups have borders, and
    // a piece on a border often has its closest neighbour on the other side.
    expect(same / 240).toBeGreaterThan(0.6);
  });
});
