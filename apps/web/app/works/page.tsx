import { formatTime, PRODUCT_NAME } from '@resonance/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ViewTransition } from 'react';
import { FAMILY_NAMES } from '@/lib/describe';
import { allWorks } from '@/lib/works';

export const metadata: Metadata = { title: 'All works' };

export default function Works() {
  const works = allWorks();
  return (
    <main className="mx-auto max-w-[1680px] px-5 pt-5 pb-20 text-[13px] md:px-10 md:pt-8">
      <header className="flex items-center justify-between">
        <Link href="/" className="py-1 font-medium">
          {PRODUCT_NAME}
        </Link>
        <Link href="/families" className="py-1 text-quiet underline-offset-4 hover:underline">
          The four families
        </Link>
      </header>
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
              <h2 className="mt-3 font-medium underline-offset-4 group-hover:underline">{title}</h2>
            </Link>
            <p className="mt-0.5 text-quiet">
              {FAMILY_NAMES[family]}
              <br />
              {tempo === null ? 'Pulse unclear' : `${tempo} BPM`}, {key}
              <br />
              {formatTime(duration)}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
