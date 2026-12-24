import type { Metadata } from 'next';
import { SiteHeader } from '@/components/site-header';
import { TakedownForm } from '@/components/takedown-form';
import { Sheet } from '@/components/ui';
import { STRIKES } from '@/server/moderation';

export const metadata: Metadata = { title: 'Copyright and takedowns' };

export default function Takedown() {
  return (
    <>
      <SiteHeader />
      <Sheet title="Copyright and takedowns">
        <p>
          People may only add music they made or have permission to use. Buying or streaming a song
          is not permission.
        </p>
        <p>
          If a sculpture here plays your music without permission, tell us below. A person reads
          every request. When it is right, nobody but its owner can open the piece or its sound any
          more, and we tell them why. An account with {STRIKES} removed pieces is closed to new
          tracks, and all its pieces are hidden.
        </p>
        <TakedownForm />
      </Sheet>
    </>
  );
}
