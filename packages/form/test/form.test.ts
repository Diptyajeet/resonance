import { readdirSync, readFileSync } from 'node:fs';
import type { Analysis } from '@resonance/shared';
import { expect, it } from 'vitest';
import { chooseFamily, FAMILIES } from '../src/index.ts';

const folder = new URL('../../../apps/web/public/tracks/', import.meta.url);

it('spreads the seed tracks over all four families', () => {
  const chosen = readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const saved = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
      return chooseFamily((saved as { analysis: Analysis }).analysis);
    });
  expect(chosen).toHaveLength(24);
  for (const family of FAMILIES) {
    expect(chosen.filter((name) => name === family).length).toBeGreaterThanOrEqual(3);
  }
});
