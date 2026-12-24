import { readFileSync } from 'node:fs';
import { FAMILIES, generateForm } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import { describe, expect, it } from 'vitest';
import { STAGES, upTo } from '@/lib/growth';

const read = (name: string) =>
  (JSON.parse(readFileSync(`public/tracks/${name}.json`, 'utf8')) as { analysis: Analysis })
    .analysis;

describe('growth', () => {
  const analysis = read('undertow');

  it('ends with exactly the measured track', () => {
    expect(upTo(analysis, 'energy')).toBe(analysis);
  });

  it('shows nothing before it has been measured', () => {
    const spine = upTo(analysis, 'rhythm');
    expect(new Set(spine.curves.energy).size).toBe(1);
    expect(new Set(spine.curves.pitchClarity)).toEqual(new Set([0]));
    expect(spine.rhythm).toEqual(analysis.rhythm);
    const coloured = upTo(analysis, 'pitch');
    expect(coloured.harmony).toEqual(analysis.harmony);
    expect(new Set(coloured.curves.energy).size).toBe(1);
  });

  it.each(FAMILIES)('gives a whole %s at every stage', (family) => {
    for (const stage of STAGES) {
      const seed = analysis.source.sha256;
      const form = generateForm({ analysis: upTo(analysis, stage), family, seed });
      const { positions } = form.levels[0]!;
      expect(positions.length).toBeGreaterThan(0);
      expect(positions.every(Number.isFinite)).toBe(true);
    }
  });
});
