import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AwsClient } from 'aws4fetch';
import { dataFolder, isLocal, required, secret, siteUrl } from './env';

/** Private files. Browsers reach them only through links that expire. */
export interface Storage {
  start(key: string): Promise<string>;
  /** A link that accepts one part of an upload. */
  partLink(key: string, storageId: string, part: number): Promise<string>;
  /** Joins the parts. `tags` are the ETag headers the browser received, in order. */
  finish(key: string, storageId: string, tags: string[]): Promise<void>;
  cancel(key: string, storageId: string): Promise<void>;
  size(key: string): Promise<number>;
  head(key: string, bytes: number): Promise<Uint8Array>;
  readLink(key: string, type: string): Promise<string>;
  remove(key: string): Promise<void>;
}

const UPLOAD_SECONDS = 15 * 60;
/** Longer than the longest track, so nobody loses the sound halfway through. */
const READ_SECONDS = 60 * 60;

/** Keys are made by this server. This stops a mistake elsewhere from leaving the folder. */
const safe = (key: string) => {
  if (!/^[\w-]{8,64}$/.test(key)) throw new Error('Unexpected storage key.');
  return key;
};

const sign = (text: string) => createHmac('sha256', secret()).update(text).digest('base64url');

function localLink(key: string, seconds: number, extra: Record<string, string>): string {
  const query = new URLSearchParams({
    ...extra,
    expires: String(Math.floor(Date.now() / 1000) + seconds),
  });
  query.sort();
  query.append('signature', sign(`${key}?${query}`));
  return `${siteUrl()}/api/storage/${key}?${query}`;
}

/** Checks a link made above and returns what it allows. */
export function openLocalLink(key: string, query: URLSearchParams): URLSearchParams | null {
  const given = Buffer.from(query.get('signature') ?? '');
  const signed = new URLSearchParams(query);
  signed.delete('signature');
  signed.sort();
  const wanted = Buffer.from(sign(`${safe(key)}?${signed}`));
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  return Number(signed.get('expires')) * 1000 > Date.now() ? signed : null;
}

const place = (key: string) => join(dataFolder(), 'files', safe(key));
const partPlace = (key: string, part: number) => `${place(key)}.${part}`;

export async function writeLocalPart(key: string, part: number, body: Uint8Array): Promise<void> {
  await mkdir(join(dataFolder(), 'files'), { recursive: true });
  await writeFile(partPlace(key, part), body);
}

export const readLocal = (key: string, start: number, end: number) =>
  createReadStream(place(key), { start, end });

const local: Storage = {
  start: async () => 'local',
  partLink: async (key, _, part) => localLink(key, UPLOAD_SECONDS, { part: String(part) }),
  async finish(key, _, tags) {
    const file = await open(place(key), 'w');
    try {
      for (let part = 1; part <= tags.length; part++) {
        await file.write(await readFile(partPlace(key, part)));
      }
    } finally {
      await file.close();
    }
    for (let part = 1; part <= tags.length; part++) await rm(partPlace(key, part));
  },
  async cancel(key) {
    for (let part = 1; part <= 10; part++) await rm(partPlace(key, part), { force: true });
  },
  size: async (key) => (await stat(place(key))).size,
  async head(key, bytes) {
    const file = await open(place(key));
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(bytes), 0, bytes, 0);
      return buffer.subarray(0, bytesRead);
    } finally {
      await file.close();
    }
  },
  readLink: async (key, type) => localLink(key, READ_SECONDS, { type }),
  remove: (key) => rm(place(key), { force: true }),
};

/** Cloudflare R2 through its S3 interface. */
function r2(): Storage {
  const client = new AwsClient({
    accessKeyId: required('R2_ACCESS_KEY_ID'),
    secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
    service: 's3',
    region: 'auto',
  });
  const base = `https://${required('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${required('R2_BUCKET')}`;
  const link = (key: string, query: Record<string, string> = {}) =>
    `${base}/${safe(key)}?${new URLSearchParams(query)}`;
  const call = async (url: string, init: RequestInit) => {
    const answer = await client.fetch(url, init);
    if (!answer.ok) throw new Error(`R2 answered ${answer.status}: ${await answer.text()}`);
    return answer;
  };
  const signed = async (method: string, seconds: number, url: string) =>
    (await client.sign(`${url}&X-Amz-Expires=${seconds}`, { method, aws: { signQuery: true } }))
      .url;
  return {
    async start(key) {
      const xml = await (await call(`${base}/${safe(key)}?uploads`, { method: 'POST' })).text();
      const found = /<UploadId>([^<]+)<\/UploadId>/.exec(xml);
      if (!found) throw new Error('R2 did not start the upload.');
      return found[1]!;
    },
    partLink: (key, uploadId, part) =>
      signed('PUT', UPLOAD_SECONDS, link(key, { partNumber: String(part), uploadId })),
    async finish(key, uploadId, tags) {
      const parts = tags.map(
        (tag, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${tag}</ETag></Part>`,
      );
      const body = `<CompleteMultipartUpload>${parts.join('')}</CompleteMultipartUpload>`;
      const answer = await call(link(key, { uploadId }), { method: 'POST', body });
      // S3 can report a failure inside a successful answer.
      const xml = await answer.text();
      if (xml.includes('<Error>')) throw new Error(`R2 could not join the parts: ${xml}`);
    },
    cancel: async (key, uploadId) => {
      await client.fetch(link(key, { uploadId }), { method: 'DELETE' });
    },
    size: async (key) =>
      Number((await call(link(key), { method: 'HEAD' })).headers.get('content-length')),
    head: async (key, bytes) =>
      new Uint8Array(
        await (await call(link(key), { headers: { range: `bytes=0-${bytes - 1}` } })).arrayBuffer(),
      ),
    readLink: (key, type) =>
      signed('GET', READ_SECONDS, link(key, { 'response-content-type': type })),
    remove: async (key) => {
      await call(link(key), { method: 'DELETE' });
    },
  };
}

let chosen: Storage | undefined;
export const storage = (): Storage => (chosen ??= isLocal() ? local : r2());

/** Where browsers fetch files from, for the security policy. Empty when it is this site. */
export const storageOrigin = () =>
  isLocal() ? '' : `https://${required('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`;

/** The kind of sound file, judged from its first bytes. Null when it is something else. */
export function soundType(head: Uint8Array): string | null {
  const text = Buffer.from(head).toString('latin1');
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WAVE') return 'audio/wav';
  if (text.startsWith('fLaC')) return 'audio/flac';
  if (text.startsWith('OggS')) return 'audio/ogg';
  if (text.slice(4, 8) === 'ftyp') return 'audio/mp4';
  if (text.startsWith('ID3')) return 'audio/mpeg';
  // An MP3 without tags starts with a frame header: 11 set bits, then a valid layer.
  if (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0 && (head[1]! & 0x06) !== 0) {
    return 'audio/mpeg';
  }
  return null;
}
