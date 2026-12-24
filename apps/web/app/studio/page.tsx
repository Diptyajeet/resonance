import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '@/components/site-header';
import { madeOf } from '@/lib/describe';
import { requireUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { listOwn } from '@/server/sculptures';

export const metadata: Metadata = { title: 'Studio' };

const STATES = {
  queued: 'Waiting for its turn',
  running: 'Being measured',
  done: '',
  failed: 'The file could not be used',
  dead: 'Something is wrong on our side',
};
const SEEN = { private: 'Private', unlisted: 'Unlisted', public: 'Public' };

export default async function Studio() {
  const user = await requireUser('/studio');
  const pieces = await listOwn(await getDb(), user.id);
  return (
    <>
      <SiteHeader>
        <Link href="/account" className="py-1 text-quiet underline-offset-4 hover:underline">
          Account
        </Link>
      </SiteHeader>
      <main className="mx-auto max-w-[880px] px-5 pt-14 pb-24 text-[13px] md:pt-20">
        <div className="flex items-end justify-between gap-4">
          <h1 className="text-[22px] font-medium">Your studio</h1>
          <Link
            href="/create"
            className="inline-flex h-10 items-center rounded-sm bg-text px-4 font-medium text-room hover:bg-white"
          >
            Add a track
          </Link>
        </div>
        {pieces.length === 0 ? (
          <p className="mt-10 text-quiet">
            Nothing here yet. Your first track becomes your first sculpture.
          </p>
        ) : (
          <ul className="mt-8 border-t border-line">
            {pieces.map((piece) => (
              <li key={piece.id} className="border-b border-line">
                <Link
                  href={`/studio/${piece.id}`}
                  className="group grid grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[1fr_12rem_6rem_6rem]"
                >
                  <span className="truncate font-medium underline-offset-4 group-hover:underline">
                    {piece.title}
                  </span>
                  <span className="col-start-1 row-start-2 text-quiet sm:col-start-2 sm:row-start-1">
                    {piece.family ? madeOf(piece.family, piece.material) : STATES[piece.state]}
                  </span>
                  <span className="col-start-2 row-start-1 text-right text-quiet sm:col-start-3 sm:text-left">
                    {piece.removedAt ? 'Removed' : SEEN[piece.visibility]}
                  </span>
                  <span className="col-start-2 row-start-2 text-right text-quiet sm:col-start-4 sm:row-start-1">
                    {piece.visibility !== 'private' &&
                      `${piece.plays} ${piece.plays === 1 ? 'play' : 'plays'}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
