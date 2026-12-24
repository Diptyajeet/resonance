// Measures how closely the sculpture follows the sound. Needs the running app.
// Usage: node scripts/bench-sync.mjs [minutes]
//
// A track that clicks once a second replaces Undertow. The sound meter marks each click with the
// audio device's clock as the click passes through. At that moment the light on the sculpture
// should stand on a whole second. The difference is the error.
import { BASE_URL, openBrowser } from './browser.mjs';

const minutes = Number(process.argv[2] ?? 10);
const seconds = minutes * 60;
const RATE = 16_000;

function clicks() {
  const wav = Buffer.alloc(44 + seconds * RATE * 2);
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
  wav.writeUInt32LE(seconds * RATE * 2, 40);
  for (let s = 1; s < seconds; s++) {
    for (let i = 0; i < RATE * 0.03; i++) {
      wav.writeInt16LE(Math.sin((i / RATE) * 2 * Math.PI * 800) * 26000, 44 + (s * RATE + i) * 2);
    }
  }
  return wav;
}

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const track = clicks();
await page.route('**/tracks/undertow.mp3', (route) =>
  route.fulfill({ body: track, contentType: 'audio/wav' }),
);
// The page was built with Undertow's own length.
await page.route('**/works/undertow?*', async (route) => {
  const answer = await route.fetch();
  const body = (await answer.text()).replaceAll(/(\\?"duration\\?":)[\d.]+/g, `$1${seconds}`);
  await route.fulfill({ response: answer, body });
});
await page.goto(`${BASE_URL}/works/undertow?measure`);
await page.locator('[data-stage=live]').waitFor();
await page.evaluate(() => {
  window.errors = [];
  let quiet = true;
  const watch = () => {
    const { drawn } = window;
    if (drawn) {
      if (quiet && drawn.loud > 0.05) {
        const click = drawn.shown - (drawn.heardAt - drawn.at);
        window.errors.push([click, (click - Math.round(click)) * 1000]);
      }
      quiet = drawn.loud < 0.02;
    }
    requestAnimationFrame(watch);
  };
  watch();
});
await page.getByRole('button', { name: /^Play/ }).click();
await page.waitForFunction((end) => (window.drawn?.shown ?? 0) > end, seconds - 1.5, {
  timeout: seconds * 1000 + 30_000,
  polling: 1000,
});
const errors = await page.evaluate(() => window.errors);
await browser.close();

const sizes = errors.map(([, error]) => Math.abs(error)).sort((a, b) => a - b);
const mean = (list) => list.reduce((sum, [, error]) => sum + error, 0) / list.length;
const report = {
  minutes,
  clicksPlayed: seconds - 1,
  clicksMeasured: errors.length,
  medianMs: sizes[Math.floor(sizes.length / 2)],
  p95Ms: sizes[Math.floor(sizes.length * 0.95)],
  worstMs: sizes.at(-1),
  driftMs: mean(errors.slice(-30)) - mean(errors.slice(0, 30)),
};
for (const [name, value] of Object.entries(report)) console.log(name, Math.round(value * 10) / 10);
