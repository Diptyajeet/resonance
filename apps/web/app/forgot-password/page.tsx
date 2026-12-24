import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';
import { safePath } from '@/lib/auth-client';
import { isLocal } from '@/server/env';

export const metadata: Metadata = { title: 'Choose a new password' };

interface Props {
  searchParams: Promise<{ next?: string; token?: string }>;
}

export default async function Page({ searchParams }: Props) {
  const { next, token } = await searchParams;
  return (
    <>
      <SiteHeader />
      <Sheet title="Choose a new password">
        <AuthForm mode="forgot" next={safePath(next)} token={token} local={isLocal()} />
      </Sheet>
    </>
  );
}
