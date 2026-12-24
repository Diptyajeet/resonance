import { defineConfig } from '@playwright/test';
import { E2E_DATA } from './e2e/data';

// With NO_GPU=1, everything is drawn by the processor, as on the machines that run CI.
const NO_GPU = [
  '--use-angle=swiftshader',
  '--use-webgpu-adapter=swiftshader',
  '--enable-unsafe-swiftshader',
];

export default defineConfig({
  testDir: 'e2e',
  snapshotPathTemplate: '{testDir}/looks/{arg}{ext}',
  // One 3D page at a time: small graphics cards cannot share.
  workers: 1,
  // Without a graphics card, a single picture can take seconds.
  timeout: process.env.CI || process.env.NO_GPU ? 150_000 : 60_000,
  expect: { timeout: 45_000 },
  use: {
    screenshot: 'only-on-failure',
    baseURL: 'http://localhost:3100',
    channel: process.platform === 'win32' ? 'msedge' : 'chromium',
    launchOptions: {
      args: [
        '--enable-unsafe-webgpu',
        '--ignore-gpu-blocklist',
        ...(process.env.NO_GPU ? NO_GPU : []),
      ],
    },
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    // Its own empty data, and an admin that the tests can sign up as.
    env: { DATA_DIR: E2E_DATA, AUTH_LIMITS: 'off', ADMIN_EMAILS: 'admin@example.com' },
    url: 'http://localhost:3100',
  },
});
