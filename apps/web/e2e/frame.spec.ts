import { expect, test, type Page } from '@playwright/test';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

for (const path of ['/', '/studies']) {
  test(`${path} draws its sculptures on the WebGL fallback without errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${path}?renderer=webgl&tier=low`);
    await expect(page.locator('[data-stage=live]')).toHaveAttribute('data-backend', 'webgl');
    expect(errors).toEqual([]);
  });
}

test('draws with WebGPU where the browser has it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  const available = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  test.skip(!available, 'This machine has no WebGPU adapter.');
  await expect(page.locator('[data-stage=live]')).toHaveAttribute('data-backend', 'webgpu');
  expect(errors).toEqual([]);
});

test('keeps the still picture and the facts when there is no 3D at all', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.locator('[data-stage=still]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Undertow' })).toBeVisible();
  const loaded = await page
    .locator('[data-stage] img')
    .evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth > 0));
  expect(loaded).toBe(true);
});
