import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, live, watchErrors } from './helpers';

const room = (page: Page) => page.getByRole('application');
const LOW = '/gallery?renderer=webgl&tier=low';

test('a visitor walks to a piece with the keyboard and opens it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(LOW);
  await live(page);
  await expectAccessible(page);
  await room(page).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('+');
  await page.keyboard.press('Enter');
  const open = page.getByRole('link', { name: 'Open and listen' });
  await expect(open).toBeVisible();
  await expect(page.getByText('Sounds alike')).toBeVisible();
  await expectAccessible(page);
  await room(page).focus();
  await page.keyboard.press('Escape');
  await expect(open).toHaveCount(0);
  await page.keyboard.press('Enter');
  await open.click();
  await expect(page).toHaveURL(/\/works\/[\w-]+$/);
  expect(errors).toEqual([]);
});

test('a link leads straight to one piece', async ({ page }) => {
  await page.goto('/works/quarry?tier=still');
  await page.getByRole('link', { name: 'See it in the gallery' }).click();
  await expect(page).toHaveURL('/gallery?at=quarry');
  await expect(page.getByRole('heading', { name: 'Quarry' })).toBeVisible();
});

test('without 3D the gallery is a list of the same pieces', async ({ page }) => {
  await page.goto('/gallery?tier=still');
  await expect(page.getByRole('main').getByRole('link', { name: 'Quarry' })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expectAccessible(page);
});

test('the list can be searched, and says so when nothing is found', async ({ page }) => {
  await page.goto('/works');
  await page.getByLabel('Title or maker').fill('quar');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('status')).toContainText('1 work found');
  await expect(page.getByRole('link', { name: 'Quarry' })).toBeVisible();
  await page.goto('/works?q=nothing+like+this&page=zebra');
  await expect(page.getByRole('status')).toContainText('0 works found');
  await expectAccessible(page);
});
