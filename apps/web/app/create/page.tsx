import type { Metadata } from 'next';
import { CreateForm } from '@/components/create-form';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Create' };

export default async function Create() {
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
