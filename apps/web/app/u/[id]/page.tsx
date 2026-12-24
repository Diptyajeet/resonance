import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { SiteHeader } from '@/components/site-header';
import { Toggle } from '@/components/toggle';
import { WorkGrid } from '@/components/work-grid';
import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { hasAccounts } from '@/server/env';
import { countPublic, listPublic } from '@/server/sculptures';
import { collectionsOf, findPerson, followersOf } from '@/server/social';

interface Props {
  params: Promise<{ id: string }>;
}

const FOLLOWS = { off: 'Follow', on: 'Following', one: 'follower', many: 'followers' };
const MOST = 60;

const find = cache(async (id: string) => findPerson(await getDb(), id).catch(() => notFound()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await find((await params).id)).name };
}

/** A person's own small exhibition. */
export default async function PersonPage({ params }: Props) {
  const { id } = await params;
  const person = await find(id);
  const viewer = await currentUser();
  const db = await getDb();
  const [pieces, total, followers, collections] = await Promise.all([
    listPublic(db, { ownerId: id, most: MOST }),
    countPublic(db, { ownerId: id }),
    followersOf(db, id, viewer),
    collectionsOf(db, id, viewer),
  ]);
  const mine = viewer?.id === id;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1680px] px-5 pb-20 text-[13px] md:px-10">
        <div className="mt-14 flex flex-wrap items-end justify-between gap-6 md:mt-20">
          <div>
            <h1 className="text-[22px] font-medium break-words">{person.name}</h1>
            <p className="mt-1 text-quiet">
              {total === 1 ? '1 sculpture' : `${total.toLocaleString('en')} sculptures`}
            </p>
          </div>
          {mine ? (
            <p className="text-quiet">
              {followers.total === 1 ? '1 follower' : `${followers.total} followers`}
            </p>
          ) : (
            hasAccounts() && (
              <Toggle
                path={`/api/people/${id}/follow`}
                on={followers.mine}
                total={followers.total}
                words={FOLLOWS}
              />
            )
          )}
        </div>
        {collections.length > 0 && (
          <section className="mt-12">
            <h2 className="text-[17px] font-medium">Collections</h2>
            <ul className="mt-4 max-w-[880px] border-t border-line">
              {collections.map((shelf) => (
                <li key={shelf.id} className="border-b border-line">
                  <Link href={`/c/${shelf.id}`} className="group flex justify-between gap-6 py-3.5">
                    <span className="truncate font-medium underline-offset-4 group-hover:underline">
                      {shelf.title}
                    </span>
                    <span className="shrink-0 text-quiet">
                      {!shelf.open && 'Only you, '}
                      {shelf.pieces === 1 ? '1 piece' : `${shelf.pieces} pieces`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {pieces.length > 0 ? (
          <WorkGrid pieces={pieces} by={false} />
        ) : (
          <p className="mt-12 text-quiet">
            {mine ? (
              <>
                Pieces that you make public stand here.{' '}
                <Link href="/studio" className="underline underline-offset-4">
                  Open your studio
                </Link>
              </>
            ) : (
              'Nothing is on show yet.'
            )}
          </p>
        )}
        {total > MOST && (
          <p className="mt-12">
            <Link
              href={`/works?q=${encodeURIComponent(person.name)}`}
              className="underline underline-offset-4"
            >
              Find the others in the list
            </Link>
          </p>
        )}
      </main>
    </>
  );
}
