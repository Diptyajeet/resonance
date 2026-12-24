// Measures frame times of the 3D views. Run against `pnpm build` and `pnpm start`.
import { cpus } from 'node:os';
import { BASE_URL, openBrowser } from './browser.mjs';

const SECONDS = 4;
const browser = await openBrowser();
console.log(`${new Date().toISOString().slice(0, 10)}, ${cpus()[0].model.trim()}, 1440x900`);
for (const [path, tier, renderer] of [
  ['/', 'medium', 'webgpu'],
  ['/', 'medium', 'webgl'],
  ['/', 'low', 'webgl'],
  ['/', 'high', 'webgpu'],
  ['/works/paper-lanterns', 'medium', 'webgpu'],
  ['/works/quarry', 'medium', 'webgpu'],
  ['/works/shoal', 'medium', 'webgpu'],
  ['/families', 'medium', 'webgpu'],
]) {
  // Device scale 2 lets each tier reach its own pixel ratio limit.
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  await page.goto(new URL(`${path}?measure&tier=${tier}&renderer=${renderer}`, BASE_URL).href);
  await page.locator('[data-stage=live]').waitFor();
  const times = await page.evaluate(async (seconds) => {
    const next = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 30; i++) await next();
    const start = await next();
    const list = [];
    for (let last = start; last - start < seconds * 1000;) {
      const now = await next();
      list.push(now - last);
      last = now;
    }
    return list.sort((a, b) => a - b);
  }, SECONDS);
  const at = (share) => times[Math.floor(share * (times.length - 1))].toFixed(1);
  const backend = await page.locator('[data-stage]').getAttribute('data-backend');
  const rate = (times.length / SECONDS).toFixed(0);
  console.log(`${path} ${tier} ${backend}: ${rate} fps, median ${at(0.5)} ms, p95 ${at(0.95)} ms`);
  await page.close();
}
await browser.close();
