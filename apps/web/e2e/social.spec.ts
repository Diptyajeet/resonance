import { expect, test } from '@playwright/test';
import { expectAccessible, position, signUp, watchErrors } from './helpers';

const PIECE = '/works/quarry?tier=still';

test('two people like, comment, collect and follow, and hear of it at once', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await signUp(page, 'Dora');
  await page.goto(PIECE);
  await page.getByRole('button', { name: 'Like', exact: true }).click();
  await expect(page.getByText('1 like', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Liked' })).toHaveAttribute('aria-pressed', 'true');

  // A comment stays pinned to the moment where the writing began.
  await page.getByRole('slider').fill('20');
  await expect(page.getByText('Pinned to 0:20')).toBeVisible();
  await page.getByLabel(/^Pinned to/).fill('The stone gives way here.');
  await page.getByRole('slider').fill('5');
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByRole('listitem').getByText('The stone gives way here.')).toBeVisible();
  await page.getByRole('button', { name: 'Go to 0:20' }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(19);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Collect' }).click();
  await page.getByLabel('New collection').fill('Heavy things');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Make it and add the piece' }).click();
  await expect(page.getByRole('checkbox', { name: 'Heavy things' })).toBeChecked();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.goto('/account');
  await page.getByRole('link', { name: /Your page/ }).click();
  await page.waitForURL(/\/u\//);
  await expect(page.getByRole('heading', { name: 'Dora' })).toBeVisible();
  const dora = page.url();
  await expectAccessible(page);

  const other = await (await browser.newContext()).newPage();
  await signUp(other, 'Eli');
  await other.goto(dora);
  await other.getByRole('link', { name: /Heavy things/ }).click();
  await expect(other.getByRole('link', { name: 'Quarry' })).toBeVisible();
  await expectAccessible(other);
  await other.goto(dora);
  await other.getByRole('button', { name: 'Follow', exact: true }).click();
  await expect(other.getByRole('button', { name: 'Following' })).toBeVisible();

  // Dora's page is still open, and the number appears without a reload.
  const news = page.getByRole('link', { name: /^News/ });
  await expect(news).toHaveText('News1 unread');
  await news.click();
  await expect(page.getByText('Eli follows you now.')).toBeVisible();
  await expect(news).toHaveText('News');
  await expectAccessible(page);

  // A closed collection is gone for everyone else.
  await page.goto(dora);
  await page.getByRole('link', { name: /Heavy things/ }).click();
  await page.waitForURL(/\/c\//);
  const shelf = page.url();
  await page.getByRole('checkbox', { name: 'Only I can see it' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
  expect((await other.goto(shelf))!.status()).toBe(404);
  expect(errors).toEqual([]);
});

test('a stranger who likes a piece is asked to sign in, and comes back', async ({ page }) => {
  await page.goto(PIECE);
  await page.getByRole('button', { name: 'Like', exact: true }).click();
  await expect(page).toHaveURL('/sign-in?next=%2Fworks%2Fquarry');
});
