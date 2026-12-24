import type { Family } from '@resonance/form';
import type { Material } from './materials';

export const FAMILY_NAMES: Record<Family, string> = {
  ribbon: 'Ribbon',
  bloom: 'Bloom',
  monolith: 'Monolith',
  swarm: 'Swarm',
};

export const MATERIAL_NAMES: Record<Material, string> = {
  glass: 'glass',
  metal: 'brushed metal',
  stone: 'stone',
  ink: 'ink',
};

const USUAL: Record<Family, Material> = {
  ribbon: 'glass',
  bloom: 'ink',
  monolith: 'stone',
  swarm: 'metal',
};

export const materialOf = (family: Family, material?: Material | null): Material =>
  material ?? USUAL[family];

/** As on a museum label: "Ribbon, glass". */
export const madeOf = (family: Family, material?: Material | null): string =>
  `${FAMILY_NAMES[family]}, ${MATERIAL_NAMES[materialOf(family, material)]}`;

const SHAPES: Record<Family, string> = {
  ribbon: 'a coiled ribbon, widest where the music is loudest',
  bloom: 'an open flower with one petal for each bar',
  monolith: 'a standing stone of stacked blocks, one for each section',
  swarm: 'a school of blades in a banking turn, one for each sound that strikes',
};

export const describe = (title: string, family: Family, material?: Material | null): string =>
  `${title}: ${SHAPES[family]}. Made of ${MATERIAL_NAMES[materialOf(family, material)]}.`;
