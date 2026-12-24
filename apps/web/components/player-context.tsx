'use client';

import { createContext, useContext } from 'react';
import type { Player } from '@/lib/player';

/** The track of the page, for the parts below the sculpture. */
export const PlayerContext = createContext<Player | undefined>(undefined);
export const usePlayer = () => useContext(PlayerContext);
