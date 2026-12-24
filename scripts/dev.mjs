// Starts the web app and the audio service together. Ctrl+C stops both.
// With --built it runs the production build instead of the development server.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const audioPort = process.env.AUDIO_PORT ?? '8011';
const mode = process.argv.includes('--built') ? 'start' : 'dev';
// Both sides get the same new token each time, so there is nothing to set up.
const env = {
  ...process.env,
  WORKER_TOKEN: process.env.WORKER_TOKEN ?? randomBytes(24).toString('hex'),
  WEB_URL: 'http://localhost:3100',
};
const uvicorn = ['uvicorn', 'resonance_audio.api:app', '--host', '127.0.0.1', '--port', audioPort];
const parts = [
  ['audio', 'uv', ['run', ...uvicorn], `${root}services/audio`],
  [
    'web',
    process.execPath,
    ['node_modules/next/dist/bin/next', mode, '-p', '3100'],
    `${root}apps/web`,
  ],
];

let stopping = false;
const running = parts.map(([name, command, args, cwd]) => {
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (text) => process.stdout.write(text.replace(/^(?=.)/gm, `[${name}] `)));
  }
  child.on('error', (error) => stop(`${name} could not start: ${error.message}`));
  child.on('exit', (code) => stop(`${name} stopped (${code}).`));
  return child;
});

function stop(reason) {
  if (stopping) return;
  stopping = true;
  if (reason) console.error(reason);
  for (const child of running) {
    // uv runs Python as its own child. Windows would leave that one behind, holding the port.
    if (process.platform === 'win32' && child.pid && child.exitCode === null) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else child.kill();
  }
  process.exitCode = reason ? 1 : 0;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
