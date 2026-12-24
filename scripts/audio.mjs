// Runs a command inside the audio service's Python environment.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../services/audio', import.meta.url));
const result = spawnSync('uv', ['run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
if (result.error) console.error('Could not start uv. Install it from https://docs.astral.sh/uv/');
process.exit(result.status ?? 1);
