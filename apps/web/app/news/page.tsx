import type { Metadata } from 'next';
import Link from 'next/link';
import { MarkSeen } from '@/components/mark-seen';
import { SiteHeader } from '@/components/site-header';
import { pathOf } from '@/lib/paths';
import { requireUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { listNews, unseen } from '@/server/notifications';

export const metadata: Metadata = { title: 'News', robots: { index: false } };

const day = (date: Date) =>
  date.toLocaleDateString('en', { day: 'numeric', month: 'long', timeZone: 'UTC' });

type News = Awaited<ReturnType<typeof listNews>>[number];

function Sentence({ kind, actorId, actor, sculptureId, title }: News) {
  const link = 'font-medium underline-offset-4 hover:underline';
  const who = (
    <Link href={`/u/${actorId}`} className={link}>
      {actor}
    </Link>
  );
  const piece = sculptureId && (
    <Link
      href={kind === 'ready' ? `/studio/${sculptureId}` : pathOf({ id: sculptureId, ownerId: '' })}
      className={link}
    >
      {title}
    </Link>
  );
  if (kind === 'ready') return <>{piece} has grown and is ready to look at.</>;
  if (kind === 'follow') return <>{who} follows you now.</>;
  const did = {
    like: 'likes',
    comment: 'said something about',
    published: 'put a new piece in the gallery:',
  }[kind];
  return (
    <>
      {who} {did} {piece}
    </>
  );
}

export default async function NewsPage() {
  const user = await requireUser('/news');
  const db = await getDb();
  const [news, waiting] = await Promise.all([listNews(db, user.id), unseen(db, user.id)]);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[720px] px-5 pt-14 pb-24 text-[13px] md:pt-20">
        <h1 className="text-[22px] font-medium">News</h1>
        {waiting > 0 && <MarkSeen key={news[0]?.id} />}
        {news.length === 0 ? (
          <p className="mt-6 text-quiet">
            Nothing yet. Likes, comments, followers and new pieces by people you follow appear here.
          </p>
        ) : (
          <ul className="mt-8 border-t border-line">
            {news.map((item) => (
              <li
                key={item.id}
                className="flex justify-between gap-6 border-b border-line py-3.5 leading-relaxed"
              >
                <p className="min-w-0 break-words">
                  <Sentence {...item} />
                  {!item.seenAt && <span className="ml-2 text-quiet">New</span>}
                </p>
                <span className="shrink-0 text-quiet">{day(item.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
