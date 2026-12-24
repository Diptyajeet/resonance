import type { Form } from '@resonance/form';
import type { SeedSlug } from './seeds';

const cache = new Map<SeedSlug, Promise<Form>>();

/** Builds a form away from the main thread, once per track. */
export function loadForm(slug: SeedSlug): Promise<Form> {
  let form = cache.get(slug);
  if (!form) {
    form = new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./form.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Form>) => {
        resolve(data);
        worker.terminate();
      };
      worker.onerror = (event) => {
        cache.delete(slug);
        reject(new Error(event.message));
        worker.terminate();
      };
      worker.postMessage(slug);
    });
    cache.set(slug, form);
  }
  return form;
}
