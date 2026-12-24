import type { Metadata } from 'next';
import { CreateForm } from '@/components/create-form';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';
import { requireUser } from '@/server/auth';
import { hasAccounts } from '@/server/env';

export const metadata: Metadata = { title: 'Create' };

const CODE = 'https://github.com/Diptyajeet/resonance';

/** For a site that only shows its own works. Says so, and where the rest can be had. */
const ShowcaseOnly = () => (
  <>
    <SiteHeader />
    <Sheet title="Grow a sculpture from a track">
      <p>
        This site shows the 24 works of the project. Growing one from your own track, accounts and
        listening rooms work when you run Resonance on your own computer. It is free.
      </p>
      <p>
        <a href={`${CODE}#getting-started`} className="underline underline-offset-4">
          How to run it
        </a>
      </p>
      <p>
        <a href={`${CODE}/blob/main/docs/demo.mp4`} className="underline underline-offset-4">
          Watch one grow, in a short video
        </a>
      </p>
    </Sheet>
  </>
);

export default async function Create() {
  if (!hasAccounts()) return <ShowcaseOnly />;
  const user = await requireUser('/create');
  return (
    <>
      <SiteHeader />
      <Sheet title="Grow a sculpture from a track">
        {user.suspendedAt ? (
          <p>
            This account can no longer add tracks, because three pieces were removed after takedown
            requests.
          </p>
        ) : (
          <CreateForm />
        )}
      </Sheet>
    </>
  );
}
