import type { Piece } from '@/components/scene';
import { loadForm } from '../load-form';
import { openDarkroom } from './darkroom';

export const FILM = { size: 1080, seconds: 10, rate: 30 };
/** Fewer pictures a second than this are a row of stills, or an empty file. */
const SLOWEST = 5;

// WebM comes first. Edge on Windows says it can record MP4, then the whole tab crashes, even with
// a plain 2D canvas. MP4 is for Safari versions that have nothing else.
const KINDS = [
  ['video/webm;codecs=vp9', 'webm'],
  ['video/webm', 'webm'],
  ['video/mp4', 'mp4'],
] as const;

/** What this browser can record, or undefined if it cannot. */
export const filmKind = () =>
  typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
    ? KINDS.find(([type]) => MediaRecorder.isTypeSupported(type))
    : undefined;

/**
 * One turn of the piece, while the light travels through the whole track. There is no sound in
 * it, because music is never offered as a download.
 */
export async function shootFilm(
  piece: Piece,
  onProgress: (share: number) => void,
  stop: AbortSignal,
): Promise<{ blob: Blob; ending: string }> {
  const kind = filmKind();
  if (!kind) throw new Error('This browser cannot record video.');
  const [type, ending] = kind;
  const form = await loadForm(piece);
  const room = await openDarkroom(form, piece, FILM.size, FILM.size);
  const stream = room.canvas.captureStream(FILM.rate);
  try {
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = ({ data }) => parts.push(data);
    const finished = new Promise<void>((done, fail) => {
      recorder.onstop = () => done();
      recorder.onerror = () => fail(new Error('The video could not be recorded.'));
    });
    recorder.start(1000);
    const began = performance.now();
    let drawn = 0;
    for (let share = 0; share < 1;) {
      stop.throwIfAborted();
      if (document.hidden) throw new Error('Keep this tab in view while the video is made.');
      const now = await new Promise(requestAnimationFrame);
      const seconds = Math.max(0, now - began) / 1000;
      // Known after two seconds, so nobody waits for a video that will be no good.
      if (seconds > 2 && drawn < seconds * SLOWEST) {
        throw new Error('This computer draws too slowly to record a video.');
      }
      share = Math.min(1, seconds / FILM.seconds);
      // Starts and ends in the same position, so that it can be repeated without a jump.
      room.draw(share, piece.moment, share * Math.PI * 2);
      drawn += 1;
      onProgress(share);
    }
    recorder.stop();
    await finished;
    return { blob: new Blob(parts, { type: type.split(';')[0]! }), ending };
  } finally {
    for (const track of stream.getTracks()) track.stop();
    room.dispose();
  }
}
