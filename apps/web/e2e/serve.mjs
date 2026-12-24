// Starts the built app on empty data, so that every run begins the same way.
import { rmSync } from 'node:fs';

if (!process.env.DATA_DIR?.endsWith('resonance-e2e')) throw new Error('DATA_DIR is not for tests.');
rmSync(process.env.DATA_DIR, { recursive: true, force: true });
process.argv.push('--built');
await import('../../../scripts/dev.mjs');
