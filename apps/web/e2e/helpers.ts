import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

export async function expectAccessible(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
}

export const live = (page: Page) => expect(page.locator('[data-stage=live]')).toBeVisible();

/** The position in the track, in seconds. */
export const position = (page: Page) =>
  page.getByRole('slider').evaluate((input: HTMLInputElement) => Number(input.value));
