import type { Piece } from '@/components/scene';
import { loadForm } from '../load-form';
import { openDarkroom } from './darkroom';

export const PICTURE = { width: 3840, height: 2160 };

/** One moment of a piece as a large PNG. */
export async function takePicture(piece: Piece, moment: number): Promise<Blob> {
  const form = await loadForm(piece);
  const room = await openDarkroom(form, piece, PICTURE.width, PICTURE.height);
  try {
    room.draw(moment);
    // Has to follow the drawing at once, before the browser clears the canvas.
    return await new Promise<Blob>((done, fail) =>
      room.canvas.toBlob(
        (blob) => (blob ? done(blob) : fail(new Error('The picture could not be saved.'))),
        'image/png',
      ),
    );
  } finally {
    room.dispose();
  }
}
