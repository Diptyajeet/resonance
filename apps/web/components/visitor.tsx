'use client';

import Link from 'next/link';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/** Who is signed in, for the parts of a page that run in the browser. */
const Visitor = createContext<string | null>(null);
const Accounts = createContext(true);

export const VisitorProvider = ({
  id,
  accounts,
  children,
}: {
  id: string | null;
  /** Whether this site lets anyone sign in at all. */
  accounts: boolean;
  children: ReactNode;
}) => (
  <Accounts value={accounts}>
    <Visitor value={id}>{children}</Visitor>
  </Accounts>
);

/** The visitor's own id, or null when nobody is signed in. */
export const useVisitor = () => useContext(Visitor);

export const StudioLink = () =>
  useContext(Accounts) && (
    <Link href="/studio" className="py-1 text-quiet underline-offset-4 hover:underline">
      Studio
    </Link>
  );

/** A link to the news, with the number of unread ones. It listens only while the tab is seen. */
export function NewsLink() {
  const visitor = useVisitor();
  const [unseen, setUnseen] = useState(0);
  useEffect(() => {
    if (!visitor) return;
    let events: EventSource | undefined;
    const listen = () => {
      if (document.hidden) {
        events?.close();
        events = undefined;
      } else if (!events) {
        // Reconnects by itself if the connection drops.
        events = new EventSource('/api/notifications/stream');
        events.onmessage = ({ data }: MessageEvent<string>) =>
          setUnseen((JSON.parse(data) as { unseen: number }).unseen);
      }
    };
    listen();
    document.addEventListener('visibilitychange', listen);
    return () => {
      document.removeEventListener('visibilitychange', listen);
      events?.close();
    };
  }, [visitor]);
  if (!visitor) return null;
  return (
    <Link href="/news" className="py-1 text-quiet underline-offset-4 hover:underline">
      News
      {unseen > 0 && (
        <span className="ml-1.5 text-text">
          {unseen > 99 ? '99+' : unseen}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );
}
