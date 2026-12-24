// Takes screenshots of the running app.
// Usage: node scripts/shoot.mjs <folder> <paths, comma separated> [sizes] [--webgl] [--tier=low]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);
const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const words = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const [folder, paths = '/', sizes = '1440x900'] = words;
const base = process.env.BASE_URL ?? 'http://localhost:3100';
mkdirSync(folder, { recursive: true });

const browser = await chromium.launch({
  // Edge ships with Windows and reaches the real graphics card. Elsewhere, use Chromium.
  channel: process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium'),
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
});

async function shoot(path, size) {
  const [width, height] = size.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  const label = `${path.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home'}-${size}`;
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) {
      console.log(label, message.type(), message.text().slice(0, 500));
    }
  });
  page.on('pageerror', (error) => console.log(label, 'page error', error.message.slice(0, 500)));
  const url = new URL(path, base);
  if (flags.includes('--webgl')) url.searchParams.set('renderer', 'webgl');
  const tier = flags.find((flag) => flag.startsWith('--tier='));
  if (tier) url.searchParams.set('tier', tier.split('=')[1]);
  const started = performance.now();
  await page.goto(url.href);
  try {
    await page.locator('[data-ready=true]').waitFor({ timeout: 45_000 });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  } catch {
    console.log(label, 'never became ready');
  }
  await page.screenshot({ path: `${folder}/${label}.png` });
  console.log(`${folder}/${label}.png`, `${Math.round(performance.now() - started)} ms`);
  await page.close();
}

// One at a time: several 3D pages at once would fight over a small graphics card.
for (const path of paths.split(',')) for (const size of sizes.split(',')) await shoot(path, size);
await browser.close();
