const HOUR = 60 * 60 * 1000;

/** On one's own computer there is no scheduler, so the app keeps the gallery tidy itself. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.DATABASE_URL) return;
  const store = globalThis as { resonanceTidy?: NodeJS.Timeout };
  clearInterval(store.resonanceTidy);
  store.resonanceTidy = setInterval(async () => {
    const [{ getDb }, { tidy }] = await Promise.all([
      import('./server/db'),
      import('./server/gallery'),
    ]);
    await getDb().then(tidy).catch(console.error);
  }, HOUR);
  store.resonanceTidy.unref();
}
