// Opens a browser that can reach the graphics card.
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  '@playwright/test',
);

export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3100';

export const openBrowser = () =>
  chromium.launch({
    // Edge ships with Windows and reaches the real graphics card. Elsewhere, use Chromium.
    channel: process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium'),
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  });
