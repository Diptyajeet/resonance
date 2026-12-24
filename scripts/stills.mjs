// Renders the still pictures shown before, or instead of, the 3D view. Needs the running app.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASE_URL, openBrowser } from './browser.mjs';

const folder = fileURLToPath(new URL('../apps/web/public/stills/', import.meta.url));
mkdirSync(folder, { recursive: true });
const browser = await openBrowser();
for (const [path, name] of [
  ['/', 'undertow'],
  ['/studies', 'studies'],
]) {
  for (const [width, height, suffix] of [
    [1600, 1000, ''],
    [540, 1170, '-portrait'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(new URL(`${path}?tier=high`, BASE_URL).href);
    await page.locator('[data-stage=live]').waitFor();
    await page.addStyleTag({ content: 'header, section, ul { visibility: hidden }' });
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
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
    writeFileSync(`${folder}${name}${suffix}.webp`, file);
    console.log(`${name}${suffix}.webp ${Math.round(file.length / 1024)} KB`);
    await page.close();
  }
}
await browser.close();
