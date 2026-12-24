import { expect, test } from '@playwright/test';
import { hasGraphicsCard, live, watchErrors } from './helpers';

for (const path of ['/', '/families', '/works/quarry', '/works/shoal', '/works/paper-lanterns']) {
  test(`${path} draws on the WebGL fallback without errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${path}?renderer=webgl&tier=low`);
    await expect(page.locator('[data-stage=live]')).toHaveAttribute('data-backend', 'webgl');
    expect(errors).toEqual([]);
  });
}

test('draws with WebGPU where the browser has it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  test.skip(
    !(await hasGraphicsCard(page)),
    'This machine has no graphics card that WebGPU can use.',
  );
  await expect(page.locator('[data-stage=live]')).toHaveAttribute('data-backend', 'webgpu');
  expect(errors).toEqual([]);
});

test('uses WebGL on Low when WebGPU has no graphics card behind it', async ({ page }) => {
  await page.addInitScript(() => {
    const adapter = { info: { isFallbackAdapter: true } };
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => adapter } });
  });
  await page.goto('/');
  const stage = page.locator('[data-stage=live]');
  await expect(stage).toHaveAttribute('data-backend', 'webgl');
  await expect(stage).toHaveAttribute('data-tier', 'low');
});

test('comes back after the graphics context is lost, then settles for the still picture', async ({
  page,
}) => {
  await page.goto('/?renderer=webgl&tier=low');
  const lose = () =>
    page
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) =>
        canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(),
      );
  await live(page);
  await lose();
  await expect(page.locator('[data-stage=loading]')).toBeVisible();
  await live(page);
  await lose();
  await expect(page.locator('[data-stage=still]')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('nothing turns when the visitor prefers reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?renderer=webgl&tier=low');
  await live(page);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const frames = (count: number) =>
    page.evaluate(
      (n) =>
        new Promise<void>((done) => {
          const step = () => (n-- ? requestAnimationFrame(step) : done());
          step();
        }),
      count,
    );
  await frames(30);
  const before = await page.locator('canvas').screenshot();
  await frames(60);
  expect((await page.locator('canvas').screenshot()).equals(before)).toBe(true);
});
