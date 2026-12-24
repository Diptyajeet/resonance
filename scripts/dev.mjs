// Starts the web app and the audio service together. Ctrl+C stops both.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const audioPort = process.env.AUDIO_PORT ?? '8011';
const uvicorn = ['uvicorn', 'resonance_audio.api:app', '--host', '127.0.0.1', '--port', audioPort];
const parts = [
  ['audio', 'uv', ['run', ...uvicorn], `${root}services/audio`],
  [
    'web',
    process.execPath,
    ['node_modules/next/dist/bin/next', 'dev', '-p', '3100'],
    `${root}apps/web`,
  ],
];

let stopping = false;
const running = parts.map(([name, command, args, cwd]) => {
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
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
  for (const child of running) child.kill();
  process.exitCode = reason ? 1 : 0;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
