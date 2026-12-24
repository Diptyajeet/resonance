import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { E2E_DATA } from './data';

export const PASSWORD = 'a long enough password';

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

export async function expectAccessible(page: Page): Promise<void> {
  // Half-faded text is not what anybody reads.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

export const live = (page: Page) => expect(page.locator('[data-stage=live]')).toBeVisible();

const NO_GPU = Boolean(process.env.CI || process.env.NO_GPU);

/**
 * For tests about something other than drawing. Without a graphics card, 3D takes the processor
 * time that they need, so they choose "Still picture", as a visitor could.
 */
export const spareProcessor = async (context: BrowserContext) => {
  if (NO_GPU) {
    await context.addInitScript(() => localStorage.setItem('quality', 'still'));
  }
};

/** There is something to look at, in 3D or not. */
export const shown = (page: Page) =>
  expect(page.locator('[data-stage=live], [data-stage=still]')).toBeVisible();

/** Whether WebGPU draws with a graphics card here. Without one, the processor does the work. */
export const hasGraphicsCard = (page: Page) =>
  page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return Boolean(adapter && !adapter.info.isFallbackAdapter);
  });

/** The position in the track, in seconds. */
export const position = (page: Page) =>
  page.getByRole('slider').evaluate((input: HTMLInputElement) => Number(input.value));

/** Signs up as a visitor does, with the link from the message that would have been sent. */
export async function signUp(page: Page, name: string) {
  await page.goto('/create');
  await page.getByRole('link', { name: 'Make an account' }).click();
  await page.getByLabel('Name').fill(name);
  const email = `${name.toLowerCase()}@example.com`;
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Make an account' }).click();
  await expect(page.getByRole('status')).toContainText('Open the link we sent');
  const mail = readFileSync(join(E2E_DATA, 'mail.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { to: string; text: string })
    .findLast(({ to }) => to === email)!;
  await page.goto(/http\S+/.exec(mail.text)![0]);
  await expect(page).toHaveURL(/\/create$/);
}
