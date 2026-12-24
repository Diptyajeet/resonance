import { PRODUCT_NAME } from '@resonance/shared';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import { OfflineHelp } from '@/components/offline-help';
import { VisitorProvider } from '@/components/visitor';
import { currentUser } from '@/server/auth';
import { hasAccounts } from '@/server/env';
import './globals.css';

const label = localFont({
  src: '../node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2',
  variable: '--font-label',
  weight: '100 900',
});

export const metadata: Metadata = {
  title: { default: PRODUCT_NAME, template: `%s · ${PRODUCT_NAME}` },
  description: 'Every song becomes a sculpture, grown from its rhythm, pitch and energy.',
};

export const viewport: Viewport = { themeColor: '#08090a' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page needs a fresh nonce for its scripts, so none can be built ahead of time.
  await connection();
  const user = await currentUser();
  return (
    <html lang="en" className={label.variable}>
      <body>
        <VisitorProvider id={user?.id ?? null} accounts={hasAccounts()}>
          {children}
        </VisitorProvider>
        <OfflineHelp />
      </body>
    </html>
  );
}
