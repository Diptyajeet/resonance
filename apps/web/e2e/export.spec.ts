import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hasGraphicsCard, live, watchErrors } from './helpers';

const save = async (page: Page, name: string) => {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name, exact: true }).click(),
  ]);
  await expect(page.getByText('Saved to your downloads.')).toBeVisible();
  return { name: file.suggestedFilename(), data: readFileSync(await file.path()) };
};

test('a piece can be saved as a picture, a silent video and a 3D file', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await page.goto('/works/paper-lanterns?renderer=webgl&tier=low');
  await live(page);

  const picture = await save(page, 'Picture');
  expect(picture.name).toBe('paper-lanterns.png');
  expect([picture.data.readUInt32BE(16), picture.data.readUInt32BE(20)]).toEqual([3840, 2160]);
  writeFileSync(test.info().outputPath('picture.png'), picture.data);
  // A black picture of this size takes about 25 kB.
  expect(picture.data.length).toBeGreaterThan(300_000);

  if (await hasGraphicsCard(page)) {
    const video = await save(page, 'Video');
    expect(video.name).toBe('paper-lanterns.webm');
    // Every WebM file starts with this number. An audio track would name its codec.
    expect(video.data.readUInt32BE(0)).toBe(0x1a45dfa3);
    expect(video.data.includes('V_VP9')).toBe(true);
    expect(video.data.includes('A_OPUS')).toBe(false);
  } else {
    await page.getByRole('button', { name: 'Video', exact: true }).click();
    await expect(page.getByText('This computer draws too slowly to record a video.')).toBeVisible();
  }

  const model = await save(page, '3D file');
  expect(model.name).toBe('paper-lanterns.glb');
  expect(model.data.toString('latin1', 0, 4)).toBe('glTF');
  expect(errors).toEqual([]);
});

test('a video can be stopped', async ({ page }) => {
  await page.goto('/works/paper-lanterns?tier=still');
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('button', { name: 'Video', exact: true })).toBeEnabled();
  await expect(page.getByText('Saved to your downloads.')).toHaveCount(0);
});
