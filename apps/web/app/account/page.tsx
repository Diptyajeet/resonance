import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountActions } from '@/components/account-actions';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Account' };

export default async function Account() {
  const user = await requireUser('/account');
  return (
    <>
      <SiteHeader />
      <Sheet title={user.name}>
        <p className="text-quiet">{user.email}</p>
        <p>
          <Link href={`/u/${user.id}`} className="underline underline-offset-4">
            Your page, with your collections
          </Link>
        </p>
        <AccountActions />
      </Sheet>
    </>
  );
}
