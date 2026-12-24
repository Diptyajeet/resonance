'use client';

import { useEffect } from 'react';
import { send } from '@/lib/api';

/** Marks the news as read once it has really been on a screen. */
export function MarkSeen() {
  useEffect(() => {
    // Not important enough for a message. It happens again on the next visit.
    send('POST', '/api/notifications').catch(() => {});
  }, []);
  return null;
}
