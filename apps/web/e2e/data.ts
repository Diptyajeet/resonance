import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Outside the project, so tests never touch the pieces you made yourself. */
export const E2E_DATA = join(tmpdir(), 'resonance-e2e');
