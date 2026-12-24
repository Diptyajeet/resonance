import { fileURLToPath } from 'node:url';

/** How to start the room service on this computer. Used by `pnpm dev` and by the tests. */
export function roomService({ port, secret, site, folder }) {
  const here = fileURLToPath(new URL('.', import.meta.url));
  return {
    command: process.execPath,
    args: [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      '--local',
      ...['--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0'],
      ...['--persist-to', folder],
      ...['--var', `SITE_URL:${site}`],
      ...['--show-interactive-dev-session', 'false', '--log-level', 'warn'],
    ],
    cwd: here,
    // Declared as a required secret in wrangler.jsonc, which makes Wrangler look for it here.
    env: { ROOMS_SECRET: secret, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
  };
}
