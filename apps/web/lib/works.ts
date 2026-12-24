import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseFamily, type Family } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import type { Material } from './materials';
import { peakMoment } from './moment';

/** What a page needs to know about a sculpture. Small enough to send to the browser. */
export interface Work {
  /** Part of its address, and the name of its still pictures. */
  slug: string;
  title: string;
  family: Family;
  /** Null for the one that usually goes with the family. */
  material: Material | null;
  /** Addresses of the analysis and the sound. */
  analysis: string;
  audio: string;
  /** Visitors' pieces have no still picture yet. */
  still: string | null;
  duration: number;
  /** Null when the pulse is unclear. */
  tempo: number | null;
  key: string;
  /** Moment shown before anything is played, from 0 to 1. */
  moment: number;
  /** Where sections begin, from 0 to 1. */
  cuts: number[];
}

const FOLDER = join(process.cwd(), 'public', 'tracks');

type Given = Pick<Work, 'slug' | 'title' | 'family' | 'material' | 'analysis' | 'audio' | 'still'>;

/** Adds what the labels say, taken from the analysis. */
export function workFrom(analysis: Analysis, given: Given): Work {
  const { rhythm, harmony, source, structure } = analysis;
  return {
    ...given,
    duration: source.duration,
    tempo: rhythm.clear ? rhythm.tempo : null,
    key: harmony.key.label,
    moment: peakMoment(analysis),
    cuts: structure.sections.slice(1).map((section) => section.start / source.duration),
  };
}

function read(file: string): Work {
  const { title, analysis } = JSON.parse(readFileSync(join(FOLDER, file), 'utf8')) as {
    title: string;
    analysis: Analysis;
  };
  const slug = file.replace('.json', '');
  return workFrom(analysis, {
    slug,
    title,
    family: chooseFamily(analysis),
    material: null,
    analysis: `/tracks/${file}`,
    audio: `/tracks/${slug}.mp3`,
    still: slug,
  });
}

let works: Work[] | undefined;

/** Every seed track, by title. Read from the disk once. */
export function allWorks(): Work[] {
  works ??= readdirSync(FOLDER)
    .filter((file) => file.endsWith('.json'))
    .map(read)
    .sort((a, b) => a.title.localeCompare(b.title));
  return works;
}

export const findWork = (slug: string): Work | undefined =>
  allWorks().find((work) => work.slug === slug);
