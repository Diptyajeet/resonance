import { send } from './api';

const MOST_TRIES = 7;

interface Started {
  id: string;
  partBytes: number;
  links: string[];
}

function putPart(link: string, part: Blob, onSent: (bytes: number) => void, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    // fetch cannot report how much has been sent.
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    signal.addEventListener('abort', stop, { once: true });
    request.open('PUT', link);
    request.upload.onprogress = (event) => onSent(event.loaded);
    request.onloadend = () => {
      signal.removeEventListener('abort', stop);
      const tag = request.getResponseHeader('etag');
      if (request.status === 200 && tag) resolve(tag);
      else reject(new Error(`The storage answered ${request.status}.`));
    };
    request.send(part);
  });
}

/** Waits longer after each failure, but goes on at once when the connection returns. */
const pause = (tries: number) =>
  new Promise<void>((done) => {
    const over = () => {
      clearTimeout(timer);
      window.removeEventListener('online', over);
      done();
    };
    const timer = setTimeout(over, Math.min(20_000, 500 * 2 ** tries));
    window.addEventListener('online', over);
  });

/**
 * Sends a file in parts and returns the new sculpture's id. When the connection drops, only
 * the part that was on its way is sent again.
 */
export async function upload(
  file: File,
  onProgress: (share: number, waiting: boolean) => void,
  signal: AbortSignal,
): Promise<string> {
  const started = await send<Started>('POST', '/api/uploads', {
    fileName: file.name,
    bytes: file.size,
    ownsRights: true,
  });
  const { id, partBytes } = started;
  let { links } = started;
  const tags: string[] = [];
  try {
    for (let i = 0; i < links.length; i++) {
      const from = i * partBytes;
      const part = file.slice(from, from + partBytes);
      for (let tries = 0; ; tries++) {
        try {
          const sent = (bytes: number) => onProgress((from + bytes) / file.size, false);
          tags.push(await putPart(links[i]!, part, sent, signal));
          break;
        } catch (error) {
          if (signal.aborted) throw error;
          if (tries + 1 >= MOST_TRIES) {
            throw new Error('The upload could not be finished. Check your connection.', {
              cause: error,
            });
          }
          onProgress(from / file.size, true);
          await pause(tries);
          // The links may have expired in the meantime.
          links = await send<Started>('GET', `/api/uploads/${id}`).then(
            (fresh) => fresh.links,
            () => links,
          );
        }
      }
    }
    return (await send<{ sculptureId: string }>('POST', `/api/uploads/${id}`, { tags }))
      .sculptureId;
  } catch (error) {
    if (tags.length < links.length) await send('DELETE', `/api/uploads/${id}`).catch(() => {});
    throw error;
  }
}
