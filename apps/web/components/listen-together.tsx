'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { messageOf, send } from '@/lib/api';
import { Button, Problem } from './ui';
import { useVisitor } from './visitor';

/** Opens a listening room that starts with this piece. */
export function ListenTogether({ id }: { id: string }) {
  const visitor = useVisitor();
  const router = useRouter();
  const here = usePathname();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function open() {
    if (!visitor) return router.push(`/sign-in?next=${encodeURIComponent(here)}`);
    setBusy(true);
    setProblem('');
    try {
      const room = await send<{ id: string }>('POST', '/api/rooms', { piece: id });
      router.push(`/rooms/${room.id}`);
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <>
      <Button look="quiet" disabled={busy} onClick={open}>
        Listen together
      </Button>
      {problem && <Problem>{problem}</Problem>}
    </>
  );
}
