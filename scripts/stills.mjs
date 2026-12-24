// Renders the still pictures shown before, or instead of, the 3D view. Needs the running app.
// Usage: node scripts/stills.mjs [slug ...]
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE_URL, openBrowser } from './browser.mjs';

const from = (path) => fileURLToPath(new URL(path, import.meta.url));
const folder = from('../apps/web/public/stills/');
mkdirSync(folder, { recursive: true });
const slugs = readdirSync(from('../apps/web/public/tracks/'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.replace('.json', ''));
const wanted = process.argv.slice(2);
const names = ['families', ...slugs].filter((name) => !wanted.length || wanted.includes(name));

const WIDE = [1600, 1000, ''];
const TALL = [540, 1170, '-portrait'];
const SQUARE = [640, 640, '-square'];

const browser = await openBrowser();
let total = 0;
for (const name of names) {
  const page = await browser.newPage({
    viewport: { width: WIDE[0], height: WIDE[1] },
    // Nothing turns, so every picture shows the angle the 3D view starts from.
    reducedMotion: 'reduce',
  });
  const path = name === 'families' ? '/families' : `/works/${name}`;
  await page.goto(new URL(`${path}?tier=high`, BASE_URL).href);
  await page.locator('[data-stage=live]').waitFor();
  await page.addStyleTag({ content: 'header, section { visibility: hidden }' });
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  for (const [width, height, suffix] of name === 'families' ? [WIDE, TALL] : [WIDE, TALL, SQUARE]) {
    await page.setViewportSize({ width, height });
    // The view redraws once after a new size. Ten frames leave room for that.
    await page.evaluate(
      () =>
        new Promise((done) => {
          let left = 10;
          const step = () => (left-- ? requestAnimationFrame(step) : done());
          step();
        }),
    );
    const png = (await page.screenshot()).toString('base64');
    // The browser is also the image encoder, which saves a native dependency.
    const webp = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', 0.82).split(',')[1];
    }, png);
    const file = Buffer.from(webp, 'base64');
    total += file.length;
    writeFileSync(`${folder}${name}${suffix}.webp`, file);
  }
  console.log(name);
  await page.close();
}
console.log(`${(total / 1e6).toFixed(1)} MB in all`);
await browser.close();
