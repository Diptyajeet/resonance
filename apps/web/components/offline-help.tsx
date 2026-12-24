'use client';

import { useEffect } from 'react';

/** Keeps a page ready that explains a lost connection. See public/sw.js. */
export function OfflineHelp() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    // Without it, the browser shows its own page. Nothing else changes.
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
