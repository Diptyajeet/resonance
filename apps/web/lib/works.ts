import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseFamily, type Family } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import { peakMoment } from './moment';

/** What a page needs to know about a sculpture. Small enough to send to the browser. */
export interface Work {
  slug: string;
  title: string;
  family: Family;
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

function read(file: string): Work {
  const { title, analysis } = JSON.parse(readFileSync(join(FOLDER, file), 'utf8')) as {
    title: string;
    analysis: Analysis;
  };
  const { rhythm, harmony, source, structure } = analysis;
  return {
    slug: file.replace('.json', ''),
    title,
    family: chooseFamily(analysis),
    duration: source.duration,
    tempo: rhythm.clear ? rhythm.tempo : null,
    key: harmony.key.label,
    moment: peakMoment(analysis),
    cuts: structure.sections.slice(1).map((section) => section.start / source.duration),
  };
}

let works: Work[] | undefined;

/** Every seed track, by title. The pages are built once, so this reads the disk only then. */
export function allWorks(): Work[] {
  works ??= readdirSync(FOLDER)
    .filter((file) => file.endsWith('.json'))
    .map(read)
    .sort((a, b) => a.title.localeCompare(b.title));
  return works;
}

export const findWork = (slug: string): Work | undefined =>
  allWorks().find((work) => work.slug === slug);
