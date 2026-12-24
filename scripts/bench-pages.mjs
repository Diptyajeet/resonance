// Measures how fast pages appear and answer on a slow phone, and whether memory grows.
// Run against `pnpm build` and `pnpm start`. Each part takes one to three minutes.
// Usage: node scripts/bench-pages.mjs [speed | memory]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { BASE_URL, openBrowser } from './browser.mjs';

const address = (path) => new URL(path, BASE_URL).href;
const RUNS = 3;
const WALKS = 10;
const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
console.log(`${new Date().toISOString().slice(0, 10)}, ${cpus()[0].model.trim()}`);

// The settings Lighthouse uses for a mid-range phone.
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const NETWORK = {
  offline: false,
  latency: 150,
  downloadThroughput: 204_800,
  uploadThroughput: 93_750,
};

/** One first visit: nothing cached. Presses the buttons given, one after another. */
async function visit(browser, path, buttons) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', NETWORK);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let bytes = 0;
  client.on('Network.loadingFinished', (event) => (bytes += event.encodedDataLength));
  await page.addInitScript(() => {
    const seen = { lcp: 0, cls: 0, inp: 0 };
    window.seen = seen;
    const watch = (type, use, more) =>
      new PerformanceObserver((list) => list.getEntries().forEach(use)).observe({
        type,
        buffered: true,
        ...more,
      });
    watch('largest-contentful-paint', (entry) => (seen.lcp = entry.startTime));
    watch('layout-shift', (entry) => (seen.cls += entry.hadRecentInput ? 0 : entry.value));
    watch(
      'event',
      (entry) => entry.interactionId && (seen.inp = Math.max(seen.inp, entry.duration)),
      { durationThreshold: 16 },
    );
  });
  await page.goto(address(path));
  const stage = page.locator('[data-stage]');
  let live = null;
  if (await stage.count()) {
    await page.locator('[data-stage=live]').waitFor({ timeout: 60_000 });
    live = await page.evaluate(() => performance.now());
  } else await page.waitForLoadState('networkidle');
  const loaded = bytes;
  for (const name of buttons) await page.getByRole('button', { name }).first().tap();
  // Two pictures later, the browser has reported how long the last answer took.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 300))),
      ),
  );
  const seen = await page.evaluate(() => window.seen);
  await context.close();
  return { ...seen, live, loaded };
}

async function speed() {
  const browser = await openBrowser();
  for (const [path, buttons] of [
    ['/', [/^Play/, /^Pause/]],
    ['/works', []],
    ['/works/undertow', [/^Play/, 'Read the form']],
    ['/gallery', []],
  ]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await visit(browser, path, buttons));
    const of = (name) => middle(runs.map((run) => run[name]));
    console.log(
      `${path}: LCP ${(of('lcp') / 1000).toFixed(2)} s, CLS ${of('cls').toFixed(3)}, ` +
        (buttons.length ? `slowest answer ${of('inp').toFixed(0)} ms, ` : '') +
        (runs[0].live ? `3D after ${(of('live') / 1000).toFixed(1)} s, ` : '') +
        `${(of('loaded') / 1e6).toFixed(2)} MB`,
    );
  }
  await browser.close();
}

/** Memory of one process in MB, as the system reports it. */
const memoryOf = (pid) =>
  process.platform === 'win32'
    ? Number(
        execFileSync('tasklist', ['/fi', `pid eq ${pid}`, '/fo', 'csv', '/nh'], {
          encoding: 'utf8',
        })
          .split('","')[4]
          .replace(/\D/g, ''),
      ) / 1024
    : Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024;

/** One tab that walks through every view again and again, without loading the site afresh. */
async function memory() {
  const second = await openBrowser();
  const page = await second.newPage({ viewport: { width: 1440, height: 900 } });
  const client = await page.context().newCDPSession(page);
  const system = await second.newBrowserCDPSession();
  await page.goto(address('/?tier=medium'));
  const rounds = [];
  for (let round = 0; round < WALKS; round++) {
    for (const path of [
      '/',
      '/works',
      '/works/undertow',
      '/gallery',
      '/families',
      '/u/house',
      '/works/quarry',
      '/takedown',
    ]) {
      await page.evaluate((to) => window.next.router.push(to), `${path}?tier=medium`);
      await page.waitForURL((url) => url.pathname === path);
      if (/^\/($|works\/|gallery|families)/.test(path)) {
        await page.locator('[data-stage=live]').waitFor();
      }
    }
    await client.send('HeapProfiler.collectGarbage');
    const { usedSize } = await client.send('Runtime.getHeapUsage');
    const { nodes } = await client.send('Memory.getDOMCounters');
    const { processInfo } = await system.send('SystemInfo.getProcessInfo');
    const graphics = memoryOf(processInfo.find(({ type }) => type === 'GPU').id);
    rounds.push(
      `${(usedSize / 1e6).toFixed(0)} MB script, ${nodes} nodes, ${graphics.toFixed(0)} MB graphics process`,
    );
  }
  console.log(`memory after each walk through 8 views:\n  ${rounds.join('\n  ')}`);
  await second.close();
}

const part = process.argv[2];
if (part !== 'memory') await speed();
if (part !== 'speed') await memory();
