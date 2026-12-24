import { defineConfig } from '@playwright/test';
import { E2E_DATA } from './e2e/data';

export default defineConfig({
  testDir: 'e2e',
  snapshotPathTemplate: '{testDir}/looks/{arg}{ext}',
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
    command: 'node e2e/serve.mjs',
    // Its own empty data, and an admin that the tests can sign up as.
    env: { DATA_DIR: E2E_DATA, AUTH_LIMITS: 'off', ADMIN_EMAILS: 'admin@example.com' },
    url: 'http://localhost:3100',
  },
});
