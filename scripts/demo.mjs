// Records the main journey in a real browser: docs/demo.mp4 and docs/demo.gif, without sound.
// Starts its own app on empty data, so nothing else may run on its ports.
// Usage: pnpm build, then pnpm demo
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_URL, openBrowser } from './browser.mjs';

const from = (path) => fileURLToPath(new URL(path, import.meta.url));
const sharp = createRequire(from('../apps/web/package.json'))('sharp');
const SIZE = { width: 1280, height: 720 };
const folder = mkdtempSync(join(tmpdir(), 'resonance-demo-'));
const data = join(folder, 'data');
mkdirSync(data);
const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

const app = spawn(process.execPath, [from('dev.mjs'), '--built'], {
  env: { ...process.env, DATA_DIR: data, AUTH_LIMITS: 'off' },
  stdio: 'ignore',
});
const answers = () =>
  fetch(BASE_URL).then(
    () => true,
    () => false,
  );
while (!(await answers())) await pause(0.3);

const browser = await openBrowser();
const open = async () => {
  const context = await browser.newContext({ viewport: SIZE });
  return context.newPage();
};

/** Signs up as a visitor does, with the link from the message that would have been sent. */
async function signUp(page, name) {
  const headers = { origin: BASE_URL };
  const email = `${name.toLowerCase()}@example.com`;
  const body = { name, email, password: 'only for this recording' };
  await page.request.post(`${BASE_URL}/api/auth/sign-up/email`, { headers, data: body });
  const mail = readFileSync(join(data, 'mail.jsonl'), 'utf8').trim().split('\n').at(-1);
  await page.goto(/http\S+/.exec(JSON.parse(mail).text)[0]);
}

process.on('exit', () => rmSync(folder, { recursive: true, force: true }));

const shots = [];
/** Keeps every picture the browser draws while something happens, with its time. */
async function film(page, title, action) {
  const client = await page.context().newCDPSession(page);
  const frames = [];
  client.on('Page.screencastFrame', ({ data: picture, metadata, sessionId }) => {
    const file = join(folder, `${shots.length}-${frames.length}.jpg`);
    writeFileSync(file, Buffer.from(picture, 'base64'));
    frames.push({ file, at: metadata.timestamp });
    client.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 92 });
  await action();
  await client.send('Page.stopScreencast');
  await client.detach();
  shots.push({ title, frames });
  console.log(`${title}: ${frames.length} pictures`);
}

const live = (page) => page.locator('[data-stage=live]').waitFor();

try {
  const page = await open();
  await page.goto(BASE_URL);
  await live(page);
  await pause(1);
  await film(page, 'A sculpture wakes when it is played', async () => {
    await pause(1.5);
    await page.getByRole('button', { name: /^Play/ }).click();
    await pause(5.5);
  });

  await page.goto(`${BASE_URL}/gallery`);
  await live(page);
  await pause(1);
  await film(page, 'Related music stands close together', async () => {
    await page.mouse.move(800, 420);
    await page.mouse.down();
    await page.mouse.move(420, 330, { steps: 90 });
    await page.mouse.up();
    await pause(1);
    await page.locator('[role=application]').press('Enter');
    await pause(3);
  });

  await signUp(page, 'Ada');
  await page.goto(`${BASE_URL}/create`);
  await page
    .getByLabel('Track', { exact: true })
    .setInputFiles(from('../apps/web/public/tracks/low-orbit.mp3'));
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Grow a sculpture' }).click();
  await page.waitForURL(/\/studio\//);
  await page.getByText('Making its form').or(page.getByText('The rhythm makes')).waitFor();
  await film(page, 'It grows from what was measured', async () => {
    await page.getByText('Energy gives it mass').waitFor();
    await pause(4);
  });

  await page.getByRole('button', { name: 'Share with a link' }).click();
  await page.getByRole('link', { name: '/s/' }).click();
  await page.getByRole('button', { name: 'Listen together' }).click();
  await page.waitForURL(/\/rooms\//);
  await page.getByRole('button', { name: /^Come in/ }).click();
  await page.getByRole('button', { name: /^Play/ }).waitFor();
  const friend = await open();
  await friend.goto(page.url());
  await film(page, 'Friends arrive as lights and hear the same moment', async () => {
    await friend.getByRole('button', { name: /^Come in/ }).click();
    await pause(1.5);
    await page.getByRole('button', { name: /^Play/ }).click();
    await pause(2.5);
    await friend.getByRole('button', { name: /pulse/i }).click();
    await pause(2.5);
  });
} finally {
  await browser.close();
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', app.pid, '/t', '/f']);
  else app.kill();
}

/** The picture that was on the screen at each step of an even rhythm. */
const evenly = ({ frames }, rate) => {
  const [first, last] = [frames[0].at, frames.at(-1).at];
  const chosen = [];
  let i = 0;
  for (let at = first; at <= last; at += 1 / rate) {
    while (i + 1 < frames.length && frames[i + 1].at <= at) i += 1;
    chosen.push(frames[i].file);
  }
  return chosen;
};

const list = join(folder, 'frames.txt');
writeFileSync(list, shots.flatMap((shot) => evenly(shot, 30)).join('\n'));
spawnSync(
  process.execPath,
  [from('audio.mjs'), 'python', '-m', 'resonance_audio.film', list, from('../docs/demo.mp4')],
  { stdio: 'inherit' },
);

const RATE = 8;
const small = await Promise.all(
  shots
    .flatMap((shot) => evenly(shot, RATE))
    .map((file) => sharp(file).resize(560).png().toBuffer()),
);
await sharp(small, { join: { animated: true } })
  .gif({ delay: small.map(() => 1000 / RATE), colours: 96, dither: 0.4, interFrameMaxError: 6 })
  .toFile(from('../docs/demo.gif'));
