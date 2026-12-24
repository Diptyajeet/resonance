import type { Form } from '@resonance/form';
import type { FormRequest } from './form.worker';

const cache = new Map<string, Promise<Form>>();
/** Forms are a few megabytes each, so only the last few are kept. */
const KEPT = 6;

/** Builds a form away from the main thread. */
export function loadForm(request: FormRequest): Promise<Form> {
  const name = `${request.analysis} ${request.family} ${request.stage ?? ''}`;
  const found = cache.get(name);
  if (found) return found;
  const form = new Promise<Form>((resolve, reject) => {
    const worker = new Worker(new URL('./form.worker.ts', import.meta.url), { type: 'module' });
    const fail = (message: string) => {
      cache.delete(name);
      worker.terminate();
      reject(new Error(message));
    };
    worker.onmessage = ({ data }: MessageEvent<{ form?: Form; error?: string }>) => {
      if (!data.form) return fail(data.error ?? 'The form could not be built.');
      resolve(data.form);
      worker.terminate();
    };
    worker.onerror = (event) => fail(event.message);
    worker.postMessage(request);
  });
  cache.set(name, form);
  if (cache.size > KEPT) cache.delete(cache.keys().next().value!);
  return form;
}
