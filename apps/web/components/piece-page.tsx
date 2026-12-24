import Link from 'next/link';
import type { Member } from '@/server/auth';
import type { Db } from '@/server/db';
import { hasAccounts, roomService, siteUrl } from '@/server/env';
import { HOUSE } from '@/server/house';
import { similarTo, type Sculpture } from '@/server/sculptures';
import { collectionsOf, commentsOn, likesOf } from '@/server/social';
import { pathOf, pictureOf } from '@/lib/paths';
import { workOf } from '@/lib/visitor-works';
import { CollectButton } from './collect-button';
import { Comments } from './comments';
import { EmbedCode } from './embed-code';
import { ExportPiece } from './export-piece';
import { ListenTogether } from './listen-together';
import { ReportButton } from './report-button';
import { SculptureView } from './sculpture-view';
import { Toggle } from './toggle';

const LIKES = { off: 'Like', on: 'Liked', one: 'like', many: 'likes' };

/** One sculpture, with everything people can do with it below. */
export async function PiecePage({
  db,
  piece,
  viewer,
  next,
}: {
  db: Db;
  piece: Sculpture;
  viewer: Member | null;
  next?: { slug: string; title: string };
}) {
  const { id, ownerId } = piece;
  const mine = ownerId === viewer?.id;
  const shared = piece.visibility !== 'private' && !piece.removedAt;
  const open = shared && piece.visibility === 'public';
  const [work, likes, notes, shelves, similar] = await Promise.all([
    workOf(db, piece),
    likesOf(db, id, viewer),
    commentsOn(db, id),
    viewer ? collectionsOf(db, viewer.id, viewer, id) : [],
    similarTo(db, piece),
  ]);
  return (
    <SculptureView
      key={id}
      work={work}
      by={ownerId === HOUSE ? undefined : piece.owner}
      next={next}
      notes={notes.map(({ id, userId, name, moment, text }) => ({
        id,
        userId,
        name,
        moment,
        text,
      }))}
      short
      countAt={mine ? undefined : `/api/sculptures/${id}/plays`}
    >
      <div className="grid gap-x-16 gap-y-14 border-t border-line px-5 py-10 text-[13px] md:grid-cols-[minmax(0,60rem)_minmax(0,24rem)] md:justify-between md:px-10">
        <div className="grid content-start gap-10">
          <section aria-label="About this piece" className="grid gap-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              {hasAccounts() && (
                <Toggle
                  path={`/api/sculptures/${id}/like`}
                  on={likes.mine}
                  total={likes.total}
                  words={LIKES}
                />
              )}
              {open && hasAccounts() && <CollectButton id={id} shelves={shelves} />}
              {shared && roomService() && <ListenTogether id={id} />}
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-quiet *:py-1">
              <li>
                <Link href={`/u/${ownerId}`} className="underline-offset-4 hover:underline">
                  More by {piece.owner}
                </Link>
              </li>
              {open && piece.x !== null && (
                <li>
                  <Link href={`/gallery?at=${id}`} className="underline-offset-4 hover:underline">
                    See it in the gallery
                  </Link>
                </li>
              )}
              {mine ? (
                <li>
                  <Link href={`/studio/${id}`} className="underline-offset-4 hover:underline">
                    Change it in your studio
                  </Link>
                </li>
              ) : (
                ownerId !== HOUSE && (
                  <li className="!py-0">
                    <ReportButton path={`sculptures/${id}`} what="piece" />
                  </li>
                )
              )}
            </ul>
            {shared && <EmbedCode address={`${siteUrl()}/embed/${id}`} title={piece.title} />}
          </section>
          {(mine || ownerId === HOUSE) && <ExportPiece work={work} maker={piece.owner} />}
          {hasAccounts() && <Comments id={id} ownerId={ownerId} notes={notes} />}
        </div>
        {similar.length > 0 && (
          <section aria-labelledby="similar">
            <h2 id="similar" className="text-[17px] font-medium">
              Sounds alike
            </h2>
            <ul className="mt-4 grid gap-4">
              {similar.map(({ piece: other, reason }) => (
                <li key={other.id}>
                  <Link
                    href={pathOf(other)}
                    className="group grid grid-cols-[88px_1fr] items-center gap-4"
                  >
                    <img
                      src={pictureOf(other)}
                      alt=""
                      width={88}
                      height={88}
                      loading="lazy"
                      className="size-22 bg-black object-cover"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium underline-offset-4 group-hover:underline">
                        {other.title}
                      </span>
                      <span className="text-quiet">{reason}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SculptureView>
  );
}
