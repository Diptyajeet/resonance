import { bloom } from './bloom.ts';
import { explain } from './explain.ts';
import { smooth, TAU } from './maths.ts';
import { monolith } from './monolith.ts';
import { ribbon } from './ribbon.ts';
import { swarm } from './swarm.ts';
import { FORM_VERSION, PATH_STEPS, type Form, type FormInput, type Shape } from './types.ts';

export { chooseFamily, familyScores } from './family.ts';
export { packDistant, unpackDistant, type Distant } from './distant.ts';
export * from './types.ts';

const BUILDERS = { ribbon, bloom, monolith, swarm };

/** How far to turn the piece at each moment, so that what is heard faces the visitor. */
function turning({ path }: Shape, follow: boolean): Float32Array {
  const angles = new Float64Array(PATH_STEPS);
  for (let i = 0; i < PATH_STEPS; i++) {
    if (!follow) {
      angles[i] = (i / (PATH_STEPS - 1)) * TAU;
      continue;
    }
    const angle = Math.atan2(path[i * 3 + 2]!, path[i * 3]!) - Math.PI / 2;
    const before = angles[i - 1] ?? angle;
    // Carry on from the last angle instead of jumping back after a full turn.
    angles[i] = angle + Math.round((before - angle) / TAU) * TAU;
  }
  return Float32Array.from(smooth(angles, PATH_STEPS, 0.12), (v) => Math.round(v * 1e4) / 1e4);
}

/** Turns an analysis into a sculpture. The same input always gives the same form. */
export function generateForm({ analysis, family, seed }: FormInput): Form {
  const shape = BUILDERS[family](analysis, seed);
  return {
    version: FORM_VERSION,
    family,
    levels: shape.levels as Form['levels'],
    path: shape.path,
    turn: turning(shape, family === 'ribbon' || family === 'swarm'),
    scrub: shape.scrub,
    stand: shape.stand,
    features: explain(analysis, shape),
  };
}
