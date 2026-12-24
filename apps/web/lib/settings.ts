'use client';

import { useSyncExternalStore } from 'react';
import { isQuality, type Quality } from './tiers';

const KEY = 'quality';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function read(): Quality {
  try {
    const saved = localStorage.getItem(KEY);
    return isQuality(saved) ? saved : 'auto';
  } catch {
    return 'auto'; // Storage can be blocked. The choice then lasts for one page.
  }
}

export function chooseQuality(quality: Quality): void {
  try {
    localStorage.setItem(KEY, quality);
  } catch {
    // See read().
  }
  for (const listener of listeners) listener();
}

/** Undefined on the server and in the first render, before the browser has been asked. */
export const useQuality = (): Quality | undefined =>
  useSyncExternalStore(subscribe, read, () => undefined);

const QUIET = '(prefers-reduced-motion: reduce)';

export const useQuietMotion = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      const query = matchMedia(QUIET);
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => matchMedia(QUIET).matches,
    () => false,
  );
