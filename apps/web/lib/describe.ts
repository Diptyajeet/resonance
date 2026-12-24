import type { Family } from '@resonance/form';

export const FAMILY_NAMES: Record<Family, string> = {
  ribbon: 'Ribbon, glass',
  bloom: 'Bloom, ink',
  monolith: 'Monolith, stone',
  swarm: 'Swarm, metal',
};

const SHAPES: Record<Family, string> = {
  ribbon: 'a coiled glass ribbon, widest where the music is loudest',
  bloom: 'an open flower of black lacquered petals, one for each bar',
  monolith: 'a standing stone of stacked blocks, one for each section',
  swarm: 'a school of metal blades in a banking turn, one for each sound that strikes',
};

export const describe = (title: string, family: Family): string => `${title}: ${SHAPES[family]}.`;
