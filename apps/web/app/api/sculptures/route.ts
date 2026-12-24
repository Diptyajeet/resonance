import { madeOf } from '@/lib/describe';
import { pictureOf } from '@/lib/paths';
import { route } from '@/server/http';
import { listOwn, listPublic, type Sculpture } from '@/server/sculptures';

const MOST = 12;

/** Pieces to choose from: the visitor's own that are shared, then public ones. */
export const GET = route(
  { who: 'anyone', limit: { name: 'search', max: 60, seconds: 60 } },
  async ({ db, user, request }) => {
    const text = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 80);
    const own = user ? await listOwn(db, user.id) : [];
    const shared = own.filter(
      ({ visibility, removedAt, analysisId, title }) =>
        visibility === 'unlisted' &&
        !removedAt &&
        analysisId &&
        title.toLowerCase().includes(text.toLowerCase()),
    );
    const found = [...shared, ...(await listPublic(db, { text, most: MOST }))] as Sculpture[];
    return found.slice(0, MOST).map((piece) => ({
      id: piece.id,
      title: piece.title,
      owner: piece.owner,
      made: madeOf(piece.family!, piece.material),
      picture: pictureOf(piece),
    }));
  },
);
