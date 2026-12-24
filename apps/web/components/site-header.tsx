import { PRODUCT_NAME } from '@resonance/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { NewsLink, StudioLink } from './visitor';

const LINKS = [
  ['/gallery', 'Gallery'],
  ['/create', 'Create'],
];

/** `over` lays the header on top of a sculpture. `children` adds links for one page. */
export function SiteHeader({ over = false, children }: { over?: boolean; children?: ReactNode }) {
  return (
    <header
      className={`flex items-center justify-between gap-4 text-[13px] ${over ? 'pointer-events-none absolute inset-x-5 top-5 md:inset-x-10 md:top-8 *:pointer-events-auto' : 'px-5 pt-5 md:px-10 md:pt-8'}`}
    >
      <Link href="/" className="py-1 font-medium">
        {PRODUCT_NAME}
      </Link>
      <nav aria-label="Main" className="flex items-center gap-3 sm:gap-6">
        {LINKS.map(([href, name]) => (
          <Link
            key={href}
            href={href!}
            className="py-1 text-quiet underline-offset-4 hover:underline"
          >
            {name}
          </Link>
        ))}
        <StudioLink />
        <NewsLink />
        {children}
      </nav>
    </header>
  );
}
