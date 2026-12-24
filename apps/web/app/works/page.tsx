import { formatTime } from '@resonance/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ViewTransition } from 'react';
import { SiteHeader } from '@/components/site-header';
import { madeOf } from '@/lib/describe';
import { allWorks } from '@/lib/works';
import { getDb } from '@/server/db';
import { listPublic } from '@/server/sculptures';

export const metadata: Metadata = { title: 'All works' };

export default async function Works() {
  const works = allWorks();
  const visitors = await listPublic(await getDb());
  return (
    <>
      <SiteHeader>
        <Link
          href="/families"
          className="hidden py-1 text-quiet underline-offset-4 hover:underline sm:block"
        >
          The four families
        </Link>
      </SiteHeader>
      <main className="mx-auto max-w-[1680px] px-5 pb-20 text-[13px] md:px-10">
        <h1 className="mt-14 text-[22px] font-medium md:mt-20">All works</h1>
        <p className="mt-1 max-w-[52ch] text-quiet">
          {works.length} original tracks, made in code. Each one grew into its own sculpture.
        </p>
        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-8 xl:grid-cols-4">
          {works.map(({ slug, title, family, tempo, key, duration }) => (
            <li key={slug}>
              <Link href={`/works/${slug}`} className="group block">
                <ViewTransition name={`work-${slug}`} default="none" share="auto">
                  <img
                    src={`/stills/${slug}-square.webp`}
                    alt=""
                    width={640}
                    height={640}
                    loading="lazy"
                    className="aspect-square w-full bg-black"
                  />
                </ViewTransition>
                <h2 className="mt-3 font-medium underline-offset-4 group-hover:underline">
                  {title}
                </h2>
              </Link>
              <p className="mt-0.5 text-quiet">
                {madeOf(family)}
                <br />
                {tempo === null ? 'Pulse unclear' : `${tempo} BPM`}, {key}
                <br />
                {formatTime(duration)}
              </p>
            </li>
          ))}
        </ul>
        {visitors.length > 0 && (
          <section className="mt-20">
            <h2 className="text-[17px] font-medium">From visitors</h2>
            <ul className="mt-5 max-w-[880px] border-t border-line">
              {visitors.map(({ id, title, owner, family, material }) => (
                <li key={id} className="border-b border-line">
                  <Link
                    href={`/s/${id}`}
                    className="group grid gap-x-6 gap-y-0.5 py-4 sm:grid-cols-[1fr_12rem_12rem]"
                  >
                    <span className="truncate font-medium underline-offset-4 group-hover:underline">
                      {title}
                    </span>
                    <span className="text-quiet">{madeOf(family!, material)}</span>
                    <span className="truncate text-quiet">{owner}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
