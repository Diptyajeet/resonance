import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectAccessible,
  live,
  position,
  shown,
  signUp,
  spareProcessor,
  watchErrors,
} from './helpers';

/** Presses Tab until something has the focus, as a person without a mouse does. */
async function tabTo(page: Page, target: Locator) {
  await target.waitFor();
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${target}.`);
}

const press = async (page: Page, target: Locator, key = 'Enter') => {
  await tabTo(page, target);
  await page.keyboard.press(key);
};

test('every page passes the accessibility check', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  const visit = async (path: string) =>
    test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await expectAccessible(page);
    });
  for (const path of [
    '/?tier=still',
    '/works',
    '/works/undertow?tier=still',
    '/families?tier=still',
    '/gallery?tier=still',
    '/u/house',
    '/embed/quarry',
    '/takedown',
    '/sign-in',
    '/sign-up',
    '/forgot-password',
    '/reset-password',
    '/offline.html',
  ])
    await visit(path);
  await signUp(page, 'Jade');
  for (const path of ['/create', '/studio', '/news', '/account']) await visit(path);
  expect(errors).toEqual([]);
});

test('the main journey works with the keyboard alone', async ({ page }) => {
  await spareProcessor(page.context());
  await signUp(page, 'Kim');
  await page.goto('/');
  await shown(page);
  await press(page, page.getByRole('button', { name: 'Play Undertow' }));
  await expect.poll(() => position(page)).toBeGreaterThan(0.5);
  await press(page, page.getByRole('button', { name: 'Pause Undertow' }), 'Space');
  await expect(page.getByRole('button', { name: 'Play Undertow' })).toBeFocused();

  await press(page, page.getByRole('link', { name: 'Gallery', exact: true }));
  await expect(page).toHaveURL(/\/gallery$/);
  await press(page, page.locator('a[href="/works"]').first());
  await expect(page).toHaveURL(/\/works$/);
  await press(page, page.getByRole('main').getByRole('link', { name: 'Basalt' }));
  await expect(page.getByRole('heading', { level: 1, name: 'Basalt' })).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Like', exact: true }));
  await expect(page.getByRole('button', { name: 'Liked' })).toBeVisible();
  await tabTo(page, page.locator('#comment'));
  await page.keyboard.type('Heavy and calm');
  await press(page, page.getByRole('button', { name: 'Comment', exact: true }));
  await expect(page.getByRole('listitem').filter({ hasText: 'Heavy and calm' })).toBeVisible();
});

test('drawing stops while the sculpture is out of sight', async ({ page }) => {
  await page.goto('/works/quarry?renderer=webgl&tier=low');
  await live(page);
  await page.getByRole('button', { name: 'Play Quarry' }).click();
  const drawn = () =>
    page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => Number(canvas.dataset.frames));
  const passed = (count: number) =>
    page.evaluate(
      (n) =>
        new Promise<void>((done) => {
          const step = () => (n-- ? requestAnimationFrame(step) : done());
          step();
        }),
      count,
    );
  await page.addStyleTag({ content: 'body { padding-bottom: 200vh }' });
  const first = await drawn();
  await expect.poll(drawn).toBeGreaterThan(first + 5);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  // Until the browser has noticed and the last frame is done.
  await passed(30);
  const hidden = await drawn();
  const heard = await position(page);
  await expect.poll(() => position(page)).toBeGreaterThan(heard + 0.5);
  expect(await drawn()).toBe(hidden);
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(drawn).toBeGreaterThan(hidden + 5);
});

test('a lost connection is explained, and the page comes back', async ({ page, context }) => {
  await page.goto('/works/quarry?tier=still');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await context.setOffline(true);
  await page.goto('/works');
  await expect(page.getByRole('heading', { name: 'There is no connection' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(24);
});
