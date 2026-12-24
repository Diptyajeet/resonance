import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Analysis } from '@resonance/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BOUND_RADIUS,
  TRIANGLE_LIMITS,
  generateForm,
  type Family,
  type Form,
} from '../src/index.ts';

const load = (slug: string): Analysis =>
  JSON.parse(
    readFileSync(new URL(`../../../apps/web/public/tracks/${slug}.json`, import.meta.url), 'utf8'),
  ).analysis;
const seeds = ['undertow', 'slow-glass', 'tin-weather'].map((slug) => ({
  slug,
  analysis: load(slug),
}));

function digest(form: Form): string {
  const hash = createHash('sha256');
  for (const mesh of form.levels) {
    for (const part of Object.values(mesh)) {
      hash.update(new Uint8Array(part.buffer, part.byteOffset, part.byteLength));
    }
  }
  hash.update(new Uint8Array(form.path.buffer)).update(new Uint8Array(form.turn.buffer));
  return hash.update(JSON.stringify(form.features)).digest('hex');
}

function expectSound(form: Form): void {
  form.levels.forEach((mesh, level) => {
    expect(mesh.index.length / 3).toBeLessThanOrEqual(TRIANGLE_LIMITS[level]!);
    const vertices = mesh.positions.length / 3;
    // Plain loops: calling expect for every number would take minutes.
    let farthest = 0;
    let finite = true;
    for (const part of [mesh.positions, mesh.normals, mesh.colours, mesh.time, mesh.depth]) {
      for (const value of part) finite &&= Number.isFinite(value);
    }
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const p = mesh.positions.subarray(i, i + 3);
      farthest = Math.max(farthest, Math.hypot(p[0]!, p[1]!, p[2]!));
    }
    let highest = 0;
    for (const value of mesh.index) highest = Math.max(highest, value);
    expect(finite).toBe(true);
    expect(farthest).toBeLessThanOrEqual(BOUND_RADIUS);
    expect(highest).toBeLessThan(vertices);
  });
  for (const { time, point } of form.features) {
    expect(time).toBeGreaterThanOrEqual(0);
    expect(time).toBeLessThanOrEqual(1);
    expect(point.every(Number.isFinite)).toBe(true);
  }
  expect(form.turn.every(Number.isFinite)).toBe(true);
}

/** Six times the signed volume. Positive when every face points outwards. */
function volume(form: Form): number {
  const { positions: p, index } = form.levels[1];
  let total = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    total +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) +
      p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return total;
}

/** Cells of a coarse grid that the surface passes through. */
function occupied(form: Form): Set<string> {
  const { positions: p } = form.levels[0];
  const cells = new Set<string>();
  for (let i = 0; i < p.length; i += 3) {
    cells.add([p[i]!, p[i + 1]!, p[i + 2]!].map((v) => Math.floor(v * 9)).join());
  }
  return cells;
}

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const list = (length: number) => fc.array(unit, { minLength: length, maxLength: length });

/** Any analysis the service's schema allows, including silent, flat and pulse-free ones. */
const anyAnalysis: fc.Arbitrary<Analysis> = fc
  .record({
    duration: fc.double({ min: 3, max: 600, noNaN: true }),
    points: fc.integer({ min: 1, max: 60 }),
    cuts: fc.uniqueArray(fc.double({ min: 0.02, max: 0.98, noNaN: true }), { maxLength: 9 }),
    tempo: fc.double({ min: 45, max: 200, noNaN: true }),
    clear: fc.boolean(),
  })
  .chain(({ duration, points, cuts, tempo, clear }) => {
    const edges = [0, ...cuts.sort((a, b) => a - b), 1].map((v) => v * duration);
    const count = edges.length - 1;
    const beats = Array.from(
      { length: Math.floor((duration * tempo) / 60) },
      (_, i) => (i * 60) / tempo,
    );
    return fc
      .record({
        curves: fc.tuple(...Array.from({ length: 8 }, () => list(points))),
        pitch: fc.array(fc.integer({ min: 0, max: 11 }), { minLength: points, maxLength: points }),
        chroma: list(12),
        energy: list(count),
        group: fc.array(fc.nat(count - 1), { minLength: count, maxLength: count }),
        percussive: unit,
        strength: unit,
      })
      .map((v): Analysis => ({
        ...seeds[0]!.analysis,
        source: { sha256: '0', duration, loudness: -12 },
        rhythm: {
          tempo,
          tempoConfidence: clear ? 1 : 0,
          clear,
          beats,
          beatStrength: beats.map(() => v.strength),
        },
        harmony: { ...seeds[0]!.analysis.harmony, chroma: v.chroma },
        structure: {
          sections: v.energy.map((energy, i) => ({
            start: edges[i]!,
            end: edges[i + 1]!,
            group: v.group[i]!,
            energy,
            chroma: v.chroma,
          })),
          peak: 0,
          peakRepeats: false,
        },
        stems: { harmonic: 1 - v.percussive, percussive: v.percussive },
        curves: {
          step: duration / points,
          energy: v.curves[0]!,
          onset: v.curves[1]!,
          low: v.curves[2]!,
          percussive: v.curves[3]!,
          brightness: v.curves[4]!,
          roughness: v.curves[5]!,
          tension: v.curves[6]!,
          pitchClarity: v.curves[7]!,
          pitch: v.pitch,
        },
      }));
  });

/** Each family has its own test file, so the slow property checks run side by side. */
export const testFamily = (family: Family) =>
  describe(family, () => {
    it('gives the same form every time', () => {
      for (const { analysis } of seeds) {
        const input = { analysis, family, seed: analysis.source.sha256 };
        expect(digest(generateForm(input))).toBe(digest(generateForm(structuredClone(input))));
      }
    });

    it('gives clearly different forms for different tracks', () => {
      const forms = seeds.map(({ analysis }) =>
        occupied(generateForm({ analysis, family, seed: 'same' })),
      );
      for (let a = 0; a < forms.length; a++) {
        for (let b = a + 1; b < forms.length; b++) {
          const shared = [...forms[a]!].filter((cell) => forms[b]!.has(cell)).length;
          const all = forms[a]!.size + forms[b]!.size - shared;
          expect(shared / all).toBeLessThan(0.62);
        }
      }
    });

    it('is sound for the seed tracks and faces outwards', () => {
      for (const { analysis } of seeds) {
        const form = generateForm({ analysis, family, seed: 'x' });
        expectSound(form);
        expect(volume(form)).toBeGreaterThan(0);
      }
    });

    it('is finite, bounded and under its triangle limit for any analysis', () => {
      fc.assert(
        fc.property(anyAnalysis, fc.string(), (analysis, seed) => {
          expectSound(generateForm({ analysis, family, seed }));
        }),
        { numRuns: 25 },
      );
    }, 60_000);
  });
