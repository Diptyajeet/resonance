import { Readable } from 'node:stream';
import { isLocal } from '@/server/env';
import { openLocalLink, readLocal, storage, writeLocalPart } from '@/server/storage';
import { PART_BYTES } from '@/server/uploads';

// Stands in for R2 on this computer. The signed link is the permission, as it is there.

type Params = { params: Promise<{ key: string }> };
const refuse = (status: number) => new Response(null, { status });

async function allowed(request: Request, { params }: Params) {
  if (!isLocal()) return null;
  const { key } = await params;
  const query = openLocalLink(key, new URL(request.url).searchParams);
  return query && { key, query };
}

export async function PUT(request: Request, context: Params) {
  const link = await allowed(request, context);
  const part = Number(link?.query.get('part'));
  if (!link || !part) return refuse(403);
  if (Number(request.headers.get('content-length')) > PART_BYTES) return refuse(413);
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.length > PART_BYTES) return refuse(413);
  await writeLocalPart(link.key, part, body);
  return new Response(null, { headers: { etag: `"${part}"` } });
}

export async function GET(request: Request, context: Params) {
  const link = await allowed(request, context);
  const type = link?.query.get('type');
  if (!link || !type) return refuse(403);
  const size = await storage()
    .size(link.key)
    .catch(() => 0);
  if (!size) return refuse(404);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '');
  const start = range ? Number(range[1]) : 0;
  const end = Math.min(size - 1, range?.[2] ? Number(range[2]) : size - 1);
  if (start > end) return refuse(416);
  const body = Readable.toWeb(readLocal(link.key, start, end)) as ReadableStream;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      'content-type': type,
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes',
      ...(range && { 'content-range': `bytes ${start}-${end}/${size}` }),
      'cache-control': 'private, max-age=3600',
      // The file came from a stranger, so a browser must never run it as a page.
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  });
}
