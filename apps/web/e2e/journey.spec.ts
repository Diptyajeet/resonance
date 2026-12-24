import { join } from 'node:path';
import { expect, test, type Browser } from '@playwright/test';
import { expectAccessible, live, PASSWORD, position, signUp, watchErrors } from './helpers';

const TRACK = join(process.cwd(), 'public/tracks/slow-glass.mp3');

const visitor = async (browser: Browser) => (await browser.newContext()).newPage();

test.describe.configure({ mode: 'serial' });

let link = '';

test('a visitor signs up, uploads a track, sees it grow, names it and shares it', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await signUp(page, 'Ada');
  await expectAccessible(page);
  const grow = page.getByRole('button', { name: 'Grow a sculpture' });
  await page.getByLabel('Track', { exact: true }).setInputFiles(TRACK);
  await expect(grow).toBeDisabled();
  await page.getByRole('checkbox').check();
  await grow.click();

  await page.waitForURL(/\/studio\/[\w-]{16}$/);
  await expect(page.getByText('The rhythm makes the spine')).toBeVisible();
  await expect(page.getByText('Pitch gives it colour')).toBeVisible();
  await expect(page.getByText('Energy gives it mass')).toBeVisible();
  await live(page);
  await expect(page.getByRole('heading', { name: 'Slow glass' })).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel('Name', { exact: true }).fill('First light');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'First light' })).toBeVisible();
  await page.getByRole('radio', { name: 'Stone' }).check();
  await expect(page.getByText('Bloom, stone')).toBeVisible();

  const id = page.url().split('/').at(-1)!;
  const stranger = await visitor(browser);
  expect((await stranger.goto(`/s/${id}`))!.status()).toBe(404);
  // A private piece stays private for its owner's own embed too.
  expect((await stranger.goto(`/embed/${id}`))!.status()).toBe(404);
  const inside = await page.context().newPage();
  expect((await inside.goto(`/embed/${id}`))!.status()).toBe(404);
  await inside.close();
  // New accounts share with a link first.
  await page.getByRole('button', { name: 'Share with a link' }).click();
  await expect(page.getByRole('link', { name: `/s/${id}` })).toBeVisible();
  link = `/s/${id}`;

  await stranger.goto(link);
  await expect(stranger.getByRole('heading', { name: 'First light' })).toBeVisible();
  await live(stranger);
  await stranger.getByRole('button', { name: /^Play/ }).click();
  await expect.poll(() => position(stranger)).toBeGreaterThan(1);
  await expectAccessible(stranger);
  await stranger.goto('/works');
  await expect(stranger.getByText('First light')).toHaveCount(0);

  await page.getByRole('radio', { name: /^Public/ }).check();
  await expect(page.getByRole('status').filter({ hasText: 'Anyone can find it' })).toBeVisible();
  await stranger.reload();
  await expect(stranger.getByRole('link', { name: /First light/ })).toBeVisible();
  await expectAccessible(stranger);
  await page.goto('/studio');
  await expect(page.getByText('1 play')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a broken file gets a plain answer', async ({ page }) => {
  await signUp(page, 'Bea');
  const file = { name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not music') };
  await page.getByLabel('Track', { exact: true }).setInputFiles(file);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grow a sculpture' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'not an MP3' })).toBeVisible();
});

test('an upload goes on after the connection drops', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill('bea@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/studio');
  await expect(page.getByText('Nothing here yet')).toBeVisible();
  await expectAccessible(page);
  let failures = 2;
  await page.route('**/api/storage/**', (route) =>
    route.request().method() === 'PUT' && failures-- > 0 ? route.abort() : route.continue(),
  );
  await page.goto('/create');
  await page.getByLabel('Track', { exact: true }).setInputFiles(TRACK);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grow a sculpture' }).click();
  await expect(page.getByText('The connection dropped')).toBeVisible();
  await page.waitForURL(/\/studio\/[\w-]{16}$/);
});

test('an admin accepts a takedown, and the piece is gone for everyone else', async ({
  page,
  browser,
}) => {
  const stranger = await visitor(browser);
  await stranger.goto('/takedown');
  await expectAccessible(stranger);
  await stranger.getByLabel('Link to the piece').fill(`http://localhost:3100${link}`);
  await stranger.getByLabel('Which work is yours?').fill('Slow Glass');
  await stranger.getByLabel('Your name').fill('Cleo');
  await stranger.getByLabel('Email').fill('cleo@example.com');
  await stranger.getByRole('checkbox').check();
  await stranger.getByRole('button', { name: 'Send the request' }).click();
  await expect(stranger.getByRole('status')).toContainText('We have your request');
  expect((await stranger.goto('/admin'))!.status()).toBe(404);

  await signUp(page, 'Admin');
  await page.goto('/admin');
  await expect(page.getByText('Slow Glass')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Remove the piece' }).click();
  await expect(page.getByText('No open requests.')).toBeVisible();
  expect((await stranger.goto(link))!.status()).toBe(404);
});

test('someone leaves, and everything of theirs goes too', async ({ page }) => {
  await page.goto('/sign-in?next=/account');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('/account');
  await expectAccessible(page);
  await page.getByLabel('Your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.waitForURL('/');
  await page.goto('/studio');
  await expect(page).toHaveURL(/\/sign-in/);
});
