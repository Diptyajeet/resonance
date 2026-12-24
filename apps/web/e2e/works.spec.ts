import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

test('lists all 24 works and opens one', async ({ page }) => {
  await page.goto('/works');
  const works = page.getByRole('main').getByRole('listitem');
  await expect(works).toHaveCount(24);
  await expectAccessible(page);
  await works.getByRole('link', { name: 'Quarry' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Quarry' })).toBeVisible();
  await expect(page).toHaveURL('/works/quarry');
});

for (const path of [
  '/works',
  '/works/quarry',
  '/families',
  '/gallery',
  '/u/house',
  '/embed/quarry',
]) {
  test(`${path} fits a 320 pixel wide screen`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`${path}?tier=still`);
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra).toBe(0);
  });
}

test('an unknown work is not found', async ({ page }) => {
  expect((await page.goto('/works/nothing'))?.status()).toBe(404);
});
