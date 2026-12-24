import { PRODUCT_NAME } from '@resonance/shared';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={label.variable}>
      <body>{children}</body>
    </html>
  );
}
