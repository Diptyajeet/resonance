'use client';

import { chooseQuality, useQuality } from '@/lib/settings';
import { QUALITIES, type Quality } from '@/lib/tiers';

export function QualityMenu() {
  const quality = useQuality() ?? 'auto';
  return (
    <label className="flex items-center gap-2 text-quiet">
      <span>Picture</span>
      <select
        value={quality}
        onChange={(event) => chooseQuality(event.target.value as Quality)}
        className="h-8 cursor-pointer rounded-sm border border-line bg-room px-2 text-text"
      >
        {QUALITIES.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
