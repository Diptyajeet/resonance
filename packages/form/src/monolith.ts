import type { Analysis } from '@resonance/shared';
import { colourAlong } from './colour.ts';
import { clamp, mix, random, round, sample, smooth, span, TAU, type Vec3 } from './maths.ts';
import { Builder, fitTo } from './mesh.ts';
import { beatsOf, bySection, force as forceOf, groupCount, sectionAt } from './music.ts';
import { PATH_STEPS, type Shape } from './types.ts';

const STEPS = 3000;
const HEIGHT = 2;
const SIDES = 12;
const DETAIL = [
  { rings: 940, perSide: 6 },
  { rings: 120, perSide: 3 },
  { rings: 38, perSide: 1 },
] as const;

/** Repeatable roughness: one value for each cell of the surface, blended between cells. */
function chips(seed: string): (side: number, height: number) => number {
  const next = random(seed);
  const rows = 46;
  const columns = SIDES * 4;
  const cells = Float64Array.from({ length: rows * columns }, () => next() - 0.5);
  const cell = (row: number, column: number) =>
    cells[clamp(row, 0, rows - 1) * columns + (column % columns)]!;
  return (side, height) => {
    const y = height * (rows - 1);
    const x = side * 4;
    const [row, column] = [Math.floor(y), Math.floor(x)];
    const top = mix(cell(row, column), cell(row, column + 1), x - column);
    const bottom = mix(cell(row + 1, column), cell(row + 1, column + 1), x - column);
    return mix(top, bottom, y - row);
  };
}

/** Time climbs from the floor. Each section is a block, and each side of it is a note. */
export function monolith(analysis: Analysis, seed: string): Shape {
  const { structure, source, curves, stems } = analysis;
  const chip = chips(seed);
  const force = forceOf(analysis, STEPS, 0.004);
  const rough = smooth(curves.roughness, STEPS, 0.02);
  const bass = smooth(curves.low, STEPS, 0.04);
  // Blocks of one group face one way, so a returning section is easy to find.
  const groups = groupCount(analysis);
  const facing = bySection(analysis, STEPS, 0.004, (i) =>
    groups < 2 ? 0 : mix(-0.62, 0.62, structure.sections[i]!.group / (groups - 1)),
  );
  // Notes sit around the stone in circle-of-fifths order, so related notes share a side.
  const sides = structure.sections.map(({ chroma }) =>
    Array.from({ length: SIDES }, (_, side) => chroma[(side * 7) % 12]!),
  );

  const groove = new Float64Array(STEPS);
  // A groove for each beat would be finer than the eye can follow, so one groove stands for a
  // bar, or for more when the track is long.
  const all = beatsOf(analysis);
  let every = 4;
  while (all.length / every > 44) every *= 2;
  const beats = Array.from({ length: Math.ceil(all.length / every) }, (_, i) => ({
    at: all[i * every]!.at,
    strength: Math.max(...all.slice(i * every, (i + 1) * every).map((beat) => beat.strength)),
  }));
  const gap = STEPS / Math.max(1, beats.length);
  const spread = clamp(gap * 0.07, 2, 7);
  for (const { at, strength } of beats) {
    const centre = at * (STEPS - 1);
    const reach = Math.ceil(spread * 3);
    for (let i = Math.max(0, Math.ceil(centre - reach)); i <= centre + reach && i < STEPS; i++) {
      const cut = strength * Math.exp(-0.5 * ((i - centre) / spread) ** 2);
      groove[i] = Math.max(groove[i]!, cut);
    }
  }
  const cutDepth = mix(0.03, 0.075, span(stems.percussive, 0.05, 0.35));

  // Blocks meet in a narrow shadow, as laid stones do.
  const joints = new Float64Array(STEPS);
  for (const { start } of structure.sections.slice(1)) {
    const centre = (start / source.duration) * (STEPS - 1);
    for (let i = Math.max(0, Math.floor(centre) - 24); i < Math.min(STEPS, centre + 24); i++) {
      joints[i] = Math.max(joints[i]!, Math.exp(-(((i - centre) / 7) ** 4)));
    }
  }

  const surface = (u: number, side: number, detail: boolean): { p: Vec3; depth: number } => {
    const notes = sides[sectionAt(analysis, u * source.duration)]!;
    const k = Math.floor(side) % SIDES;
    const push = sample(force, u);
    const corner = (i: number): [number, number] => {
      const angle = (i / SIDES) * TAU;
      const reach = mix(0.58, 1.2, notes[i % SIDES]!);
      return [Math.cos(angle) * reach, Math.sin(angle) * reach];
    };
    // Straight lines between the twelve corners keep the sides flat, like split stone.
    const [a, b] = [corner(k), corner(k + 1)];
    const t = side - Math.floor(side);
    let size = mix(0.23, 0.56, push);
    // The foot spreads and the top is dressed, so the stone sits and ends on purpose.
    size *= 1 - 0.1 * clamp((u - 0.985) / 0.015) ** 2;
    if (detail) {
      size *= 1 - sample(groove, u) * cutDepth;
      size *= 1 - sample(joints, u) * 0.2;
      size *= 1 + chip(side, u) * mix(0.01, 0.07, clamp(sample(rough, u) * 1.6));
    }
    const x = mix(a[0], b[0], t) * size;
    const z = mix(a[1], b[1], t) * size * mix(0.42, 0.72, sample(bass, u));
    const angle = sample(facing, u);
    return {
      p: [
        x * Math.cos(angle) - z * Math.sin(angle),
        (u - 0.5) * HEIGHT,
        x * Math.sin(angle) + z * Math.cos(angle),
      ],
      depth: size * 0.3,
    };
  };

  const colours = colourAlong(analysis, STEPS);
  const builders = DETAIL.map(({ rings, perSide }, level) => {
    const builder = new Builder(colours);
    const around = SIDES * perSide;
    for (let i = 0; i < rings; i++) {
      const u = i / (rings - 1);
      for (let j = 0; j < around; j++) {
        const { p, depth } = surface(u, j / perSide, level === 0);
        builder.point(p, u, depth);
      }
    }
    const foot = builder.point([0, -HEIGHT / 2, 0], 0, 0.1);
    const top = builder.point([0, HEIGHT / 2, 0], 1, 0.1);
    const last = (rings - 1) * around;
    for (let j = 0; j < around; j++) {
      const next = (j + 1) % around;
      for (let row = 0; row < last; row += around) {
        builder.triangle(row + j, row + around + j, row + next);
        builder.triangle(row + next, row + around + j, row + around + next);
      }
      builder.triangle(foot, j, next);
      builder.triangle(top, last + next, last + j);
    }
    return builder;
  });
  const fit = fitTo(builders, [0, 0, 0]);
  const path = new Float32Array(PATH_STEPS * 3);
  for (let i = 0; i < PATH_STEPS; i++) {
    path.set(fit.apply([0, (i / (PATH_STEPS - 1) - 0.5) * HEIGHT, 0]).map(round), i * 3);
  }
  return {
    levels: builders.map((builder) => builder.finish(fit)),
    path,
    scrub: 'path',
    stand: 'base',
    words: {
      peak: 'Broadest block',
      beat: 'Grooves',
      every,
      bass: 'Depth of the stone',
      tension: 'Which sides stand out',
    },
  };
}
