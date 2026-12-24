import { ribbon } from './ribbon.ts';
import { FORM_VERSION, type Form, type FormInput } from './types.ts';

export * from './types.ts';

const BUILDERS = { ribbon };

/** Turns an analysis into a sculpture. The same input always gives the same form. */
export function generateForm({ analysis, family, seed }: FormInput): Form {
  const { levels, path } = BUILDERS[family](analysis, seed);
  return { version: FORM_VERSION, family, levels: levels as Form['levels'], path };
}
