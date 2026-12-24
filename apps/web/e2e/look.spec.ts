import { expect, test } from '@playwright/test';
import { live } from './helpers';

// Fixed camera, moment and seed. The simplest settings look the same on every graphics card, so
// one set of pictures serves Windows and Linux. After a change that is meant, make them again:
//   pnpm --filter @resonance/web exec playwright test look --update-snapshots
test.use({ viewport: { width: 800, height: 500 }, contextOptions: { reducedMotion: 'reduce' } });

for (const [name, path] of [
  ['ribbon', '/works/undertow'],
  ['bloom', '/works/paper-lanterns'],
  ['monolith', '/works/quarry'],
  ['swarm', '/works/shoal'],
  ['families', '/families'],
] as const) {
  test(`${name} looks as it did`, async ({ page }) => {
    await page.goto(`${path}?renderer=webgl&tier=low`);
    await live(page);
    await page.addStyleTag({ content: 'header, section { visibility: hidden !important }' });
    await expect(page.locator('[data-stage]')).toHaveScreenshot(`${name}.png`, {
      threshold: 0.1,
      maxDiffPixelRatio: 0.01,
    });
  });
}
