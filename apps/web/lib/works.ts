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
  /** The name of a picture in public/stills, or the address of a square one. */
  still: string;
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

interface SeedTrack {
  slug: string;
  title: string;
  family: Family;
  analysis: Analysis;
}

/** The tracks that come with the site. Read from the disk each time, because they are large. */
export const seedTracks = (): SeedTrack[] =>
  readdirSync(FOLDER)
    .filter((file) => file.endsWith('.json'))
    .map(readTrack);

function readTrack(file: string): SeedTrack {
  const { title, analysis } = JSON.parse(readFileSync(join(FOLDER, file), 'utf8')) as {
    title: string;
    analysis: Analysis;
  };
  return { slug: file.replace('.json', ''), title, family: chooseFamily(analysis), analysis };
}

/** A seed track as a page shows it. Its files are part of the site. */
export const workFromSeed = ({ slug, title, family, analysis }: SeedTrack): Work =>
  workFrom(analysis, {
    slug,
    title,
    family,
    material: null,
    analysis: `/tracks/${slug}.json`,
    audio: `/tracks/${slug}.mp3`,
    still: slug,
  });

let works: Work[] | undefined;

/** Every seed track, by title. Read from the disk once. */
export function allWorks(): Work[] {
  works ??= seedTracks()
    .map(workFromSeed)
    .sort((a, b) => a.title.localeCompare(b.title));
  return works;
}

export const findWork = (slug: string): Work | undefined =>
  allWorks().find((work) => work.slug === slug);
