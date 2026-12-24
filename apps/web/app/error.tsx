'use client';

import { SiteHeader } from '@/components/site-header';
import { Button, Sheet } from '@/components/ui';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <>
      <SiteHeader />
      <Sheet title="Something went wrong">
        <p>This page could not be shown. Your work is safe.</p>
        <Button onClick={reset} className="justify-self-start">
          Try again
        </Button>
      </Sheet>
    </>
  );
}
