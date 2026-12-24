import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // One 3D page at a time: small graphics cards cannot share.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 45_000 },
  use: {
    baseURL: 'http://localhost:3100',
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
    launchOptions: { args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: 'pnpm start',
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
  },
});
