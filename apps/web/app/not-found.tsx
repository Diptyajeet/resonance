import Link from 'next/link';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <Sheet title="There is nothing here">
        <p>The link may be wrong, or the piece may be private or deleted.</p>
        <p>
          <Link href="/works" className="underline underline-offset-4">
            See all works
          </Link>
        </p>
      </Sheet>
    </>
  );
}
