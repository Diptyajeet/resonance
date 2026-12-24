import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { expectAccessible, position, shown, signUp, spareProcessor, watchErrors } from './helpers';

const TRACK = join(process.cwd(), 'public/tracks/slow-glass.mp3');

const visitor = async (browser: Browser, options = {}) =>
  (await browser.newContext(options)).newPage();

interface Playing {
  roomPlayer?: { time(): number; getState(): string };
}

const come = async (page: Page, address?: string) => {
  // The timing is only readable with this.
  if (address) await page.goto(`${address}?measure`);
  await page.getByRole('button', { name: 'Come in' }).click();
  await expect(page.locator('[data-room=inside]')).toBeVisible();
};

const state = (page: Page) =>
  page.evaluate(() => (window as Playing).roomPlayer?.getState() ?? 'none');

/** How far apart two pages play, in seconds, by the computer's own clock. */
async function apart(a: Page, b: Page): Promise<number> {
  const [first, second] = await Promise.all(
    [a, b].map((page) =>
      page.evaluate(() => {
        const player = (window as Playing).roomPlayer!;
        const clock = (performance.timeOrigin + performance.now()) / 1000;
        return player.getState() === 'playing' ? player.time() - clock : NaN;
      }),
    ),
  );
  return Math.abs(first! - second!);
}
const inTime = (a: Page, b: Page) => expect.poll(() => apart(a, b)).toBeLessThan(0.06);

const people = (page: Page) => page.getByRole('region', { name: /^Here now/ });

test('friends hear the same moment, and control passes on when the host leaves', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await spareProcessor(page.context());
  await signUp(page, 'Gwen');
  await page.goto('/works/quarry');
  await page.getByRole('button', { name: 'Listen together' }).click();
  await page.waitForURL(/\/rooms\/[\w-]+$/);
  const address = page.url();
  await expect(page.getByRole('heading', { name: "Gwen's listening room" })).toBeVisible();
  await expectAccessible(page);
  await come(page, address);
  await expect(people(page)).toContainText('You in control');

  const guest = await visitor(browser);
  await spareProcessor(guest.context());
  await come(guest, address);
  await expect(page.getByText('Guest came in.')).toBeVisible();
  await expect(people(guest)).toContainText('Gwen in control');
  // Guests see where the music is, but cannot move it.
  await expect(guest.getByRole('slider')).toHaveCount(0);
  await shown(guest);
  await page.getByRole('button', { name: /^Play/ }).click();
  await inTime(page, guest);
  await page.getByRole('slider').press('ArrowRight');
  await expect.poll(() => position(page)).toBeGreaterThan(5);
  await inTime(page, guest);
  await expectAccessible(page);
  await expectAccessible(guest);

  await guest.getByRole('button', { name: 'Send a pulse' }).click();
  await expect(people(page).locator('li', { hasText: 'Guest' }).locator('.pulse')).toBeAttached();

  await page.getByRole('button', { name: /^Pause/ }).click();
  await expect.poll(() => state(guest)).toBe('paused');

  // Another piece, chosen from the keyboard.
  await page.getByRole('button', { name: 'Change the piece' }).press('Enter');
  await page.getByLabel('Search').fill('basalt');
  await expect(page.getByRole('list', { name: 'Pieces' }).getByRole('listitem')).toHaveCount(1);
  await expectAccessible(page);
  await page.getByRole('button', { name: /^Basalt/ }).press('Enter');
  await expect(guest.getByRole('heading', { name: 'Basalt' })).toBeVisible();

  // A reload is not leaving.
  await page.reload();
  await come(page);
  await expect(people(page)).toContainText('You in control');
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('button', { name: 'Come in' })).toBeVisible();
  await expect(guest.getByText('You have control now.')).toBeVisible();
  await guest.getByRole('button', { name: /^Play/ }).click();
  await expect.poll(() => position(guest)).toBeGreaterThan(1);

  // Whoever comes back, now on a phone, finds the room as it is.
  const phone = await visitor(browser, {
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  await phone.goto(`${address}?measure&tier=still`);
  await come(phone);
  await expect(phone.locator('canvas')).toHaveCount(0);
  await expect(people(phone)).toContainText('Guest 1 in control');
  await inTime(guest, phone);
  await guest.getByRole('button', { name: /^Give control to/ }).click();
  await expect(phone.getByText('You have control now.')).toBeVisible();
  await expect(phone.getByRole('slider')).toBeVisible();
  await expect(guest.getByRole('slider')).toHaveCount(0);
  await expectAccessible(phone);
  expect(errors).toEqual([]);
});

test('the music goes on while a lost connection comes back', async ({ page }) => {
  const lines: { close: () => Promise<void> }[] = [];
  let down = false;
  await page.routeWebSocket(/\/rooms\//, (socket) => {
    if (down) return void socket.close({ code: 3000 });
    socket.connectToServer();
    lines.push(socket);
  });
  await signUp(page, 'Hugo');
  await page.goto('/works/basalt?tier=still');
  await page.getByRole('button', { name: 'Listen together' }).click();
  await page.waitForURL(/\/rooms\//);
  await come(page, page.url());
  await page.getByRole('button', { name: /^Play/ }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(1);
  down = true;
  await lines.at(-1)!.close();
  await expect(page.getByText('The connection was lost.')).toBeVisible();
  const then = await position(page);
  await expect.poll(() => position(page)).toBeGreaterThan(then + 1);
  expect(await state(page)).toBe('playing');
  down = false;
  await expect(page.getByText('The connection was lost.')).toHaveCount(0);
  await expect(people(page)).toContainText('You in control');
});

test('a piece leaves the room as soon as its maker hides it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signUp(page, 'Iris');
  await page.getByLabel('Track', { exact: true }).setInputFiles(TRACK);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grow a sculpture' }).click();
  await page.waitForURL(/\/studio\/[\w-]{16}$/);
  const id = page.url().split('/').at(-1)!;
  await page.getByRole('button', { name: 'Share with a link' }).click();
  await page.getByRole('link', { name: `/s/${id}` }).click();
  await page.getByRole('button', { name: 'Listen together' }).click();
  await page.waitForURL(/\/rooms\//);

  const guest = await visitor(browser);
  await come(guest, page.url());
  await expect(guest.getByRole('heading', { name: 'Slow glass' })).toBeVisible();
  await page.goto(`/studio/${id}`);
  await page.getByRole('radio', { name: /^Private/ }).check();
  await expect(guest.getByRole('heading', { name: 'Nothing is playing' })).toBeVisible();
  await expect(guest.getByText('Choose a piece for everyone.')).toBeVisible();
  await expectAccessible(guest);
});

test('a room that does not exist is not found', async ({ page }) => {
  expect((await page.goto('/rooms/nothing-here'))!.status()).toBe(404);
});
