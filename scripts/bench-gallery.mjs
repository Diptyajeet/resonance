// Flies through a gallery of 1,000 sculptures and measures it. Fill one first:
//   DATA_DIR=<empty folder> pnpm --filter @resonance/web fill:gallery
// then run `pnpm build` and start it on the same folder: DATA_DIR=<folder> pnpm start
import { cpus } from 'node:os';
import { BASE_URL, openBrowser } from './browser.mjs';

const SECONDS = 6;
console.log(`${new Date().toISOString().slice(0, 10)}, ${cpus()[0].model.trim()}, 1440x900`);

async function open(browser, tier, renderer) {
  // Device scale 2 lets each tier reach its own pixel ratio limit.
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  let bytes = 0;
  client.on('Network.loadingFinished', (event) => (bytes += event.encodedDataLength));
  await page.goto(new URL(`/gallery?measure&tier=${tier}&renderer=${renderer}`, BASE_URL).href);
  await page.locator('[data-stage=live]').waitFor();
  const first = bytes;
  await page.waitForFunction(() => window.gallery && !window.gallery.busy);
  return { page, client, first, whole: () => bytes };
}

/** Frame times and the most draw calls while something happens. */
const measure = (page, action, seconds = SECONDS) =>
  page.evaluate(
    async ({ action, seconds }) => {
      const next = () => new Promise(requestAnimationFrame);
      const { controls } = window.gallery;
      const start = await next();
      const times = [];
      let calls = 0;
      let triangles = 0;
      let step = 0;
      for (let last = start; last - start < seconds * 1000;) {
        const now = await next();
        times.push(now - last);
        last = now;
        calls = Math.max(calls, window.gallery.calls);
        triangles = Math.max(triangles, window.gallery.triangles);
        // One piece after another, chosen on the page as a visitor would.
        if (action === 'visit' && (now - start) / 1500 >= step) {
          const room = document.querySelector('[role=application]');
          const similar = document.querySelectorAll('section li button');
          if (step === 0 || !similar.length) {
            room.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
          } else similar[step % similar.length].click();
          step += 1;
        }
        // A steady flight in a wide loop, with fresh squares coming in all the time.
        if (action === 'fly' && (now - start) / 120 > step) {
          const angle = (step / (seconds * 8.3)) * Math.PI * 4;
          controls.walk(Math.cos(angle) * 0.22, Math.sin(angle) * 0.22);
          if (step % 12 === 6) controls.zoom(Math.floor(step / 12) % 2 ? 1.5 : 1 / 1.5);
          step += 1;
        }
      }
      times.sort((a, b) => a - b);
      return { times, calls, triangles };
    },
    { action, seconds },
  );

const report = (name, { times, calls, triangles }) => {
  const at = (share) => times[Math.floor(share * (times.length - 1))].toFixed(1);
  const rate = (times.length / (times.reduce((sum, time) => sum + time, 0) / 1000)).toFixed(0);
  const slow = times.filter((time) => time > 1000 / 45 + 1).length;
  console.log(
    `${name}: ${rate} fps, median ${at(0.5)} ms, p95 ${at(0.95)} ms, longest ${at(1)} ms, ` +
      `${slow} of ${times.length} frames below 45 fps, ` +
      `${calls} draw calls, ${(triangles / 1e6).toFixed(2)} M triangles`,
  );
};

for (const [tier, renderer] of [
  ['medium', 'webgpu'],
  ['medium', 'webgl'],
  ['low', 'webgl'],
]) {
  // A browser of its own, because what an earlier page left behind on the graphics card would
  // slow the next one down.
  const browser = await openBrowser();
  const { page, client, first, whole } = await open(browser, tier, renderer);
  const backend = await page.locator('[data-stage]').getAttribute('data-backend');
  const name = `${tier} ${backend}`;
  report(`${name}, standing`, await measure(page, 'stand', 3));
  report(`${name}, flying`, await measure(page, 'fly'));
  report(`${name}, visiting pieces`, await measure(page, 'visit'));
  if (tier === 'medium' && renderer === 'webgpu') {
    const mb = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;
    console.log(`download: ${mb(first)} to the first view, ${mb(whole())} after flying`);
    const size = async () => {
      await client.send('HeapProfiler.collectGarbage');
      const { usedSize } = await client.send('Runtime.getHeapUsage');
      const { geometries, textures, pieces } = await page.evaluate(() => window.gallery);
      return `${(usedSize / 1e6).toFixed(0)} MB, ${geometries} geometries, ${textures} textures, ${pieces} pieces`;
    };
    const rounds = [await size()];
    for (let i = 0; i < 3; i++) {
      await measure(page, 'fly', 5);
      await page.waitForFunction(() => !window.gallery.busy);
      rounds.push(await size());
    }
    console.log(`memory after each round of flying: ${rounds.join(' | ')}`);
  }
  await browser.close();
}
