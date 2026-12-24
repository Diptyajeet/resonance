import { createAuthClient } from 'better-auth/react';

export const authClient = createAuthClient();

/** Only paths on this site. Anything else could send a visitor to a copy of it. */
export const safePath = (path: string | undefined): string =>
  path && /^\/(?![/\\])/.test(path) ? path : '/studio';
