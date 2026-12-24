import { readFileSync } from 'node:fs';
import type { Analysis } from '@resonance/shared';
import { expect, it } from 'vitest';
import { FAMILIES, generateForm, packDistant, unpackDistant } from '../src/index.ts';

const file = new URL('../../../apps/web/public/tracks/undertow.json', import.meta.url);
const { analysis } = JSON.parse(readFileSync(file, 'utf8')) as { analysis: Analysis };

it.each(FAMILIES)('keeps the shape and colours of a distant %s', (family) => {
  const form = generateForm({ analysis, family, seed: 'seed' });
  const mesh = form.levels[2];
  const packed = packDistant(form);
  const found = unpackDistant(packed);
  expect(packed.length).toBeLessThan(10_000);
  expect(Array.from(found.index)).toEqual(Array.from(mesh.index));
  const off = (a: ArrayLike<number>, b: Float32Array) =>
    Math.max(...Array.from(b, (value, i) => Math.abs(value - a[i]!)));
  expect(off(found.positions, mesh.positions)).toBeLessThan(0.005);
  expect(found.colours.every((value) => value >= 0 && value <= 1)).toBe(true);
});
