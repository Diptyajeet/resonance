import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test.use({
  permissions: ['microphone'],
  launchOptions: {
    // A made-up microphone that beeps once a second.
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test('a recording becomes a sculpture', async ({ page }) => {
  await signUp(page, 'Finn');
  await page.getByRole('button', { name: 'Record' }).click();
  await page.getByRole('button', { name: 'Stop at 0:05' }).click();
  await expect(page.getByText('Recording.wav')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grow a sculpture' }).click();
  await page.waitForURL(/\/studio\/[\w-]{16}$/);
  await expect(page.getByRole('heading', { name: 'Recording' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Recording' })).toBeVisible();
});
