import type { Metadata } from 'next';
import { AuthForm } from '@/components/auth-form';
import { SiteHeader } from '@/components/site-header';
import { Sheet } from '@/components/ui';
import { safePath } from '@/lib/auth-client';
import { isLocal } from '@/server/env';

export const metadata: Metadata = { title: 'Sign in' };

interface Props {
  searchParams: Promise<{ next?: string; token?: string }>;
}

export default async function Page({ searchParams }: Props) {
  const { next, token } = await searchParams;
  return (
    <>
      <SiteHeader />
      <Sheet title="Sign in">
        <AuthForm mode="sign-in" next={safePath(next)} token={token} local={isLocal()} />
      </Sheet>
    </>
  );
}
