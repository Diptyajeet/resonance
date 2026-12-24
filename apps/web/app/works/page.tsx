import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { SiteHeader } from '@/components/site-header';
import { Button, inputClass } from '@/components/ui';
import { WorkGrid } from '@/components/work-grid';
import { FAMILY_NAMES } from '@/lib/describe';
import { getDb } from '@/server/db';
import { FAMILIES } from '@/server/schema';
import { countPublic, listPublic, SORTS } from '@/server/sculptures';

export const metadata: Metadata = { title: 'All works' };

const ON_A_PAGE = 24;
const SORT_NAMES = { new: 'Newest first', title: 'By title', plays: 'Most played' };

/** Anything unexpected in the address falls back to the plain list. */
const asked = z.object({
  q: z.string().trim().max(80).catch(''),
  family: z.enum(FAMILIES).optional().catch(undefined),
  sort: z.enum(SORTS).catch('new'),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export default async function Works({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { q, family, sort, page } = asked.parse(await searchParams);
  const db = await getDb();
  const search = { text: q, family, sort };
  const [pieces, total] = await Promise.all([
    listPublic(db, { ...search, most: ON_A_PAGE, skip: (page - 1) * ON_A_PAGE }),
    countPublic(db, search),
  ]);
  const pages = Math.max(1, Math.ceil(total / ON_A_PAGE));
  const address = (to: number) => {
    const query = new URLSearchParams({
      ...(q && { q }),
      ...(family && { family }),
      ...(sort !== 'new' && { sort }),
      ...(to > 1 && { page: String(to) }),
    });
    return query.size ? `/works?${query}` : '/works';
  };
  const selectClass = `${inputClass} w-auto! bg-room`;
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
          Each track grew into its own sculpture.{' '}
          <Link href="/gallery" className="underline underline-offset-4">
            Walk among them in the gallery
          </Link>
        </p>
        <form role="search" className="mt-8 flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 basis-60 gap-1.5 sm:max-w-80">
            <span className="font-medium">Title or maker</span>
            <input name="q" type="search" defaultValue={q} maxLength={80} className={inputClass} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Family</span>
            <select name="family" defaultValue={family ?? ''} className={selectClass}>
              <option value="">All</option>
              {FAMILIES.map((name) => (
                <option key={name} value={name}>
                  {FAMILY_NAMES[name]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Order</span>
            <select name="sort" defaultValue={sort} className={selectClass}>
              {SORTS.map((name) => (
                <option key={name} value={name}>
                  {SORT_NAMES[name]}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" look="quiet">
            Search
          </Button>
        </form>
        <p role="status" className="mt-6 text-quiet">
          {total === 1 ? '1 work' : `${total.toLocaleString('en')} works`}
          {(q || family) && (
            <>
              {' found. '}
              <Link href="/works" className="underline underline-offset-4">
                Show all
              </Link>
            </>
          )}
        </p>
        <WorkGrid pieces={pieces} />
        {pages > 1 && (
          <nav aria-label="Pages" className="mt-14 flex items-center gap-6">
            {page > 1 && (
              <Link href={address(page - 1)} className="py-1 underline underline-offset-4">
                Previous
              </Link>
            )}
            <span className="text-quiet">
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link href={address(page + 1)} className="py-1 underline underline-offset-4">
                Next
              </Link>
            )}
          </nav>
        )}
      </main>
    </>
  );
}
