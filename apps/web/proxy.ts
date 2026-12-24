import { NextResponse, type NextRequest } from 'next/server';

// Uploads go straight to R2, and sound comes straight from it.
const storage = process.env.R2_ACCOUNT_ID
  ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
  : '';
// Listening rooms are a service of their own.
const rooms = process.env.ROOMS_URL ?? (process.env.DATABASE_URL ? '' : 'ws://127.0.0.1:8012');

/** Pages that make no sense where nobody can sign in. "Create" explains why. See server/env.ts. */
const FOR_MEMBERS =
  /^\/(sign-in|sign-up|forgot-password|reset-password|studio|account|news|admin|takedown)(\/|$)/;

/** Only scripts that this response names may run. */
export function proxy(request: NextRequest) {
  if (process.env.ACCOUNTS === 'off' && FOR_MEMBERS.test(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL('/create', request.url));
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // React sets positions and view transitions through style attributes.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    `media-src 'self' blob: ${storage}`,
    `connect-src 'self' ${storage} ${rooms}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    // Only the player made for it may be shown inside other websites.
    `frame-ancestors ${request.nextUrl.pathname.startsWith('/embed/') ? '*' : "'none'"}`,
  ].join('; ');
  const headers = new Headers(request.headers);
  // Next.js reads the nonce from here and puts it on its own scripts.
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = { matcher: '/((?!api|_next/static|tracks|stills|favicon.ico).*)' };
