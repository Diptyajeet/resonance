/** What the server sends while a track is measured. */
export interface News {
  state: 'queued' | 'running' | 'done' | 'failed' | 'dead';
  stage: string | null;
  progress: number;
  facts: { tempo?: string; key?: string };
  error: string | null;
}

export function sentence({ state, stage, progress, error }: News): string {
  if (state === 'queued') return 'Waiting for its turn';
  if (state === 'failed') return error ?? 'This file could not be measured.';
  if (state === 'dead') return 'Something is wrong on our side. We have been told about it.';
  if (state === 'done') return 'Measured';
  if (stage === 'fetch' || stage === 'decode') return 'Opening the file';
  if (stage === 'measure') return `Listening, ${Math.round(progress * 100)}%`;
  return 'Looking for sections that return';
}
