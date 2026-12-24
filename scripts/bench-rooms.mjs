// Measures how closely two browsers in one listening room play the same moment.
// Usage: pnpm build, then node scripts/bench-rooms.mjs [seconds]
//
// Two separate browsers play a track that clicks four times a second. In each one, a small
// listener between the track and the speakers notes the exact sample where a click begins, and
// the audio device says when that sample is heard. Nothing of the app's own timing is used.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_URL, openBrowser } from './browser.mjs';

const seconds = Number(process.argv[2] ?? 20);
const GAP = 250;
const RATE = 48_000;
const PIECE = 'undertow';
const folder = join(tmpdir(), 'resonance-bench-rooms');

function clicks(length) {
  const wav = Buffer.alloc(44 + length * RATE * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(length * RATE * 2, 40);
  for (let start = 0; start < length * RATE; start += (GAP / 1000) * RATE) {
    for (let i = 0; i < 480; i++) {
      wav.writeInt16LE(Math.cos((i / RATE) * 2 * Math.PI * 1000) * 24000, 44 + (start + i) * 2);
    }
  }
  return wav;
}

/** Runs in the page, before anything else. */
function listen(code) {
  window.heard = [];
  const create = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (element) {
    const source = create.call(this, element);
    const address = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    void this.audioWorklet.addModule(address).then(() => {
      const node = new AudioWorkletNode(this, 'clicks', { numberOfOutputs: 0 });
      node.port.onmessage = ({ data }) => {
        // Waits until the click has left the speakers, then asks the device when that was.
        setTimeout(() => {
          const { contextTime, performanceTime } = this.getOutputTimestamp();
          const at = performanceTime + (data - contextTime) * 1000;
          window.heard.push(performance.timeOrigin + at);
        }, 300);
      };
      source.connect(node);
    });
    return source;
  };
}

const WORKLET = `registerProcessor('clicks', class extends AudioWorkletProcessor {
  quiet = 9999;
  process([input]) {
    const samples = input[0];
    if (!samples) { this.quiet += 128; return true; }
    for (let i = 0; i < samples.length; i++) {
      if (Math.abs(samples[i]) > 0.2) {
        if (this.quiet > ${RATE / 20}) this.port.postMessage(currentTime + i / sampleRate);
        this.quiet = 0;
      } else this.quiet += 1;
    }
    return true;
  }
});`;

const answers = () =>
  fetch(BASE_URL).then(
    () => true,
    () => false,
  );
if (await answers()) throw new Error('Stop the running app first. This test starts its own.');
rmSync(folder, { recursive: true, force: true });
const app = spawn(process.execPath, ['scripts/dev.mjs', '--built'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: { ...process.env, DATA_DIR: folder, AUTH_LIMITS: 'off' },
  stdio: 'ignore',
});
const browsers = [];

async function come(viewport) {
  const browser = await openBrowser();
  browsers.push(browser);
  const page = await browser.newPage({ viewport, bypassCSP: true });
  await page.addInitScript(listen, WORKLET);
  const track = clicks(120);
  await page.route(`**/tracks/${PIECE}.mp3`, (route) => {
    const [, from] = /bytes=(\d+)-/.exec(route.request().headers().range ?? '') ?? [];
    const start = Number(from ?? 0);
    return route.fulfill({
      status: from === undefined ? 200 : 206,
      body: track.subarray(start),
      headers: {
        'content-type': 'audio/wav',
        'accept-ranges': 'bytes',
        'content-range': `bytes ${start}-${track.length - 1}/${track.length}`,
      },
    });
  });
  return page;
}

async function openRoom(page) {
  const email = 'bench@example.com';
  const headers = { origin: BASE_URL };
  const made = await page.request.post(`${BASE_URL}/api/auth/sign-up/email`, {
    headers,
    data: { name: 'Bench', email, password: 'only for this test run' },
  });
  if (!made.ok()) throw new Error(await made.text());
  const mails = readFileSync(join(folder, 'mail.jsonl'), 'utf8').trim().split('\n');
  await page.goto(/http\S+/.exec(JSON.parse(mails.at(-1)).text)[0]);
  const room = await page.request.post(`${BASE_URL}/api/rooms`, {
    headers,
    data: { piece: PIECE },
  });
  if (!room.ok()) throw new Error(await room.text());
  return `${BASE_URL}/rooms/${(await room.json()).id}?measure`;
}

/** Differences between clicks that both played, in milliseconds. */
function compare(a, b) {
  const pairs = [];
  let j = 0;
  for (const time of a) {
    while (j + 1 < b.length && Math.abs(b[j + 1] - time) < Math.abs(b[j] - time)) j += 1;
    if (b.length && Math.abs(b[j] - time) < GAP / 2) pairs.push([time, time - b[j]]);
  }
  return pairs;
}

const share = (values, part) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * part))];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const show = (name, pairs) => {
  const sizes = pairs.map(([, gap]) => Math.abs(gap));
  const [half, most, worst] = [0.5, 0.95, 1].map((part) => share(sizes, part)?.toFixed(1));
  console.log(
    `${name}: median ${half} ms, p95 ${most} ms, worst ${worst} ms, ${sizes.length} clicks`,
  );
};

try {
  while (!(await answers())) await wait(200);
  const host = await come({ width: 900, height: 600 });
  const address = await openRoom(host);
  const guest = await come({ width: 900, height: 600 });
  const pages = [host, guest];
  for (const page of pages) {
    await page.goto(address);
    await page.locator('[data-stage=live]').waitFor();
    await page.getByRole('button', { name: 'Come in' }).click();
    await page.locator('[data-room=inside]').waitFor();
  }
  const heard = () => Promise.all(pages.map((page) => page.evaluate(() => window.heard)));
  const between = async (from, to = Infinity) =>
    compare(...(await heard())).filter(([time]) => time > from && time < to);
  const trace = (from, pairs) => {
    if (!process.env.TRACE) return;
    const points = pairs.map(
      ([time, gap]) => `${((time - from) / 1000).toFixed(1)}:${gap.toFixed(0)}`,
    );
    console.log(points.join(' '));
  };
  /** How long after `from` everything stays within 20 ms, and the clicks after that. */
  const together = async (from) => {
    const after = await between(from);
    trace(from, after);
    const last = after.findLastIndex(([, gap]) => Math.abs(gap) > 20);
    const first = after[last + 1];
    return { took: first ? Math.round(first[0] - from) : Infinity, clicks: after.slice(last + 1) };
  };

  // One start, then a long time without touching anything.
  const began = Date.now();
  await host.getByRole('button', { name: /^Play/ }).click();
  await wait(seconds * 1000);
  const steady = await between(began + 2000);
  trace(began, steady);
  show('one start, left alone', steady);
  const mean = (list) => list.reduce((sum, [, gap]) => sum + gap, 0) / list.length;
  const drift = mean(steady.slice(-20)) - mean(steady.slice(0, 20));
  console.log(`  drift from start to end: ${drift.toFixed(1)} ms`);

  // Every jump of the host is a new start for both.
  const jumps = [];
  for (let i = 0; i < 8; i++) {
    const at = Date.now();
    await host.getByRole('slider').press(i % 2 ? 'ArrowLeft' : 'ArrowRight');
    await wait(3000);
    // What was on its way to the speakers before the jump does not count.
    jumps.push(await together(at + 450));
  }
  show(
    '8 jumps by the host',
    jumps.flatMap(({ clicks }) => clicks),
  );
  const list = (results) => results.map(({ took }) => took + 450).join(', ');
  console.log(`  together again after: ${list(jumps)} ms`);

  // The guest comes in while the music plays.
  const late = [];
  for (let i = 0; i < 3; i++) {
    await guest.reload();
    await guest.getByRole('button', { name: 'Come in' }).click();
    await guest.locator('[data-room=inside]').waitFor();
    const at = Date.now();
    await wait(4500);
    late.push(await together(at));
  }
  show(
    'coming in late, 3 times',
    late.flatMap(({ clicks }) => clicks),
  );
  console.log(`  in time after: ${late.map(({ took }) => took).join(', ')} ms`);

  // Pushed out of time on purpose. This also shows that the measurement would notice.
  const before = (await between(Date.now() - 2000)).at(-1)[1];
  const pushed = Date.now();
  await guest.evaluate(() => (window.roomPlayer.element.currentTime += 0.1));
  await wait(6000);
  const push = await between(pushed);
  trace(pushed, push);
  const most = Math.max(...push.map(([, gap]) => gap)) - before;
  const back = push.findLast(([, gap]) => Math.abs(gap) > 20);
  console.log(
    `pushed by 100 ms: seen as ${most.toFixed(0)} ms, back within 20 ms after ${back ? Math.round(back[0] - pushed) : 0} ms`,
  );
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', `${app.pid}`, '/T', '/F']);
  else app.kill('SIGINT');
}
