import { expect, test } from '@playwright/test';
import { expectAccessible, live, position, watchErrors } from './helpers';

const LOW = '?renderer=webgl&tier=low';

test('the entrance has one button, which plays the music and brings the controls', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto(`/${LOW}`);
  await live(page);
  await expect(page.getByRole('button')).toHaveCount(1);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Play Undertow' }).click();
  await expect(page.locator('main')).toHaveAttribute('data-meter', 'shared');
  await expect.poll(() => position(page)).toBeGreaterThan(0.5);
  await page.getByRole('button', { name: 'Pause Undertow' }).click();
  await expect(page.getByRole('button', { name: 'Play Undertow' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('live readings arrive as messages when memory cannot be shared', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'crossOriginIsolated', { value: false });
  });
  await page.goto(`/works/shoal${LOW}&measure`);
  await live(page);
  await page.getByRole('button', { name: 'Play Shoal' }).click();
  await expect(page.locator('main')).toHaveAttribute('data-meter', 'messages');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { drawn: { loud: number } }).drawn.loud))
    .toBeGreaterThan(0.01);
});

test('dragging on the form moves through the music, and beside it turns the piece', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/works/quarry${LOW}`);
  await live(page);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.12, height * 0.4);
  await page.mouse.down();
  await page.mouse.move(width * 0.25, height * 0.4, { steps: 4 });
  await page.mouse.up();
  expect(await position(page)).toBe(0);

  await page.mouse.move(width / 2, height * 0.4);
  await page.mouse.down();
  await expect.poll(() => position(page)).toBeGreaterThan(20);
  const before = await position(page);
  await page.mouse.move(width / 2, height * 0.55, { steps: 6 });
  // Time climbs the stone, so dragging down goes back.
  await expect.poll(() => position(page)).toBeLessThan(before - 5);
  await page.mouse.up();
});

test('Read the form explains each part and jumps to it from the keyboard', async ({ page }) => {
  await page.goto(`/works/paper-lanterns${LOW}`);
  await live(page);
  await page.getByRole('button', { name: 'Read the form' }).press('Enter');
  const items = page.getByRole('region', { name: 'What each part means' }).getByRole('button');
  await expect(items).toHaveCount(5);
  await expectAccessible(page);
  await items.first().press('Enter');
  await expect.poll(() => position(page)).toBeGreaterThan(40);

  const slider = page.getByRole('slider');
  const before = await position(page);
  await slider.press('ArrowLeft');
  await expect.poll(() => position(page)).toBeCloseTo(before - 5, 0);
});

test('without any 3D, the picture, the facts and the music remain', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined });
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/works/tin-weather');
  await expect(page.locator('[data-stage=still]')).toBeVisible();
  const shown = await page
    .locator('[data-stage] img')
    .evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth > 0));
  expect(shown).toBe(true);
  await expect(page.getByText('D major')).toBeVisible();
  await page.getByRole('button', { name: 'Play Tin Weather' }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(0.5);
  await page.getByRole('button', { name: 'Read the form' }).click();
  await expect(
    page.getByRole('region', { name: 'What each part means' }).getByRole('button'),
  ).toHaveCount(5);
  await expectAccessible(page);
});

test('the chosen picture quality is kept', async ({ page }) => {
  await page.goto('/works/tin-weather');
  await page.getByLabel('Picture').selectOption('still');
  await expect(page.locator('[data-stage=still]')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Picture')).toHaveValue('still');
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('a track that cannot load says so', async ({ page }) => {
  await page.route('**/tracks/tin-weather.mp3', (route) => route.abort());
  await page.goto(`/works/tin-weather?tier=still`);
  await page.getByRole('button', { name: 'Play Tin Weather' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('could not be played');
});
