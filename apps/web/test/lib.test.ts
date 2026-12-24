import { describe, expect, it } from 'vitest';
import { FIELDS, Ring, ringBytes, SLOTS } from '../lib/ring';
import { Governor, type Tier } from '../lib/tiers';

describe('ring', () => {
  const record = (at: number) => Float32Array.from({ length: FIELDS }, (_, i) => (i ? i : at));

  it('returns the newest reading that has been heard, not the newest one written', () => {
    const ring = new Ring(new ArrayBuffer(ringBytes()));
    for (let i = 0; i < 40; i++) ring.write(record(i));
    expect(ring.read(25.5).at).toBe(25);
    expect(ring.read(1000).at).toBe(39);
  });

  it('keeps working after it wraps around many times', () => {
    const ring = new Ring(new ArrayBuffer(ringBytes()));
    const last = SLOTS * 5 + 17;
    for (let i = 0; i <= last; i++) ring.write(record(i));
    expect(ring.read(last - 30).at).toBe(last - 30);
    // Older than everything kept: the oldest safe reading.
    expect(ring.read(0).at).toBeGreaterThan(last - SLOTS);
  });

  it('is silent before anything is written', () => {
    expect(new Ring(new ArrayBuffer(ringBytes())).read(5).low).toBe(0);
  });
});

describe('governor', () => {
  const run = (tier: Tier, frame: number, frames = 90) => {
    const governor = new Governor();
    let answer: Tier | null = null;
    for (let i = 0; i < frames; i++) answer = governor.watch(tier, frame) ?? answer;
    return answer;
  };

  it('steps down one tier when frames are slow, and stops at Low', () => {
    expect(run('high', 40)).toBe('medium');
    expect(run('medium', 40)).toBe('low');
    expect(run('low', 40)).toBeNull();
  });

  it('leaves a steady 60 frames a second alone', () => {
    expect(run('medium', 16.7, 1000)).toBeNull();
  });

  it('ignores a tab that was hidden', () => {
    expect(run('medium', 5000, 1000)).toBeNull();
  });
});
