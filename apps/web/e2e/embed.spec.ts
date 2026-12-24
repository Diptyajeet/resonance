import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { expectAccessible, live, position, watchErrors } from './helpers';

test('a piece plays inside another website', async ({ page, baseURL }) => {
  const errors = watchErrors(page);
  // A real second origin. Browsers keep made-up public ones away from this computer.
  const code = `<iframe src="${baseURL}/embed/quarry?tier=low&renderer=webgl" width="480" height="600" allow="autoplay"></iframe>`;
  const blog = createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<title>Blog</title><link rel="icon" href="data:,">${code}`);
  });
  await new Promise<void>((done) => blog.listen(0, '127.0.0.1', done));
  await page.goto(`http://127.0.0.1:${(blog.address() as AddressInfo).port}`);
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'Quarry' })).toBeVisible();
  // Nothing heavy until someone asks for it.
  await expect(frame.locator('canvas')).toHaveCount(0);
  await frame.getByRole('button', { name: 'Play Quarry' }).click();
  await expect(frame.locator('[data-stage=live]')).toBeVisible();
  await expect
    .poll(() =>
      frame.getByRole('slider').evaluate((input: HTMLInputElement) => Number(input.value)),
    )
    .toBeGreaterThan(1);
  await expect(frame.getByRole('link', { name: /Resonance/ })).toHaveAttribute(
    'href',
    /\/works\/quarry$/,
  );
  expect(errors).toEqual([]);
  blog.close();
});

test('only the embedded player may be framed', async ({ page, request }) => {
  const rule = async (path: string) =>
    (await request.get(path)).headers()['content-security-policy'];
  expect(await rule('/embed/quarry')).toContain('frame-ancestors *');
  for (const path of ['/', '/works/quarry', '/sign-in', '/embedded']) {
    expect(await rule(path)).toContain("frame-ancestors 'none'");
  }
  await page.goto('/embed/quarry');
  await expectAccessible(page);
  await page.goto('/works/quarry?tier=low&renderer=webgl');
  await live(page);
  expect(await position(page)).toBe(0);
});
