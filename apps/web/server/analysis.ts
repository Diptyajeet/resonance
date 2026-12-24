import 'server-only';
import type { Analysis } from '@resonance/shared';
import { z } from 'zod';

const unit = z.number().min(0).max(1);
const list = <T extends z.ZodType>(item: T) => z.array(item).max(20_000);
const notes = z.array(unit).length(12);

/** Results come from our own worker, but they are checked like any other input. */
export const analysisShape = z
  .strictObject({
    analysisVersion: z.int().positive(),
    source: z.strictObject({
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      duration: z.number().positive().max(600),
      loudness: z.number(),
    }),
    rhythm: z.strictObject({
      tempo: z.number().min(0).max(400),
      tempoConfidence: unit,
      clear: z.boolean(),
      beats: list(z.number().min(0).max(600)),
      beatStrength: list(unit),
    }),
    harmony: z.strictObject({
      key: z.strictObject({
        tonic: z.int().min(0).max(11),
        mode: z.enum(['major', 'minor']),
        confidence: unit,
        clear: z.boolean(),
        label: z.string().max(40),
      }),
      chroma: notes,
    }),
    timbre: z.strictObject({
      brightness: unit,
      roughness: unit,
      mfccMean: z.array(z.number()).length(13),
      mfccSpread: z.array(z.number()).length(13),
    }),
    structure: z.strictObject({
      sections: z
        .array(
          z.strictObject({
            start: z.number().min(0),
            end: z.number().max(600.5),
            group: z.int().min(0),
            energy: unit,
            chroma: notes,
          }),
        )
        .min(1)
        .max(200),
      peak: z.int().min(0),
      peakRepeats: z.boolean(),
    }),
    stems: z.strictObject({ harmonic: unit, percussive: unit }),
    curves: z.strictObject({
      step: z.number().positive(),
      energy: list(unit),
      onset: list(unit),
      low: list(unit),
      percussive: list(unit),
      brightness: list(unit),
      roughness: list(unit),
      tension: list(unit),
      pitch: list(z.int().min(0).max(11)),
      pitchClarity: list(unit),
    }),
    fingerprint: z.array(z.number()).length(40),
  })
  .refine((a) => a.structure.peak < a.structure.sections.length, 'The peak is not a section.')
  .refine((a) => a.rhythm.beats.length === a.rhythm.beatStrength.length, 'Beats do not match.')
  .refine((a) => {
    const sizes = Object.values(a.curves).flatMap((curve) =>
      Array.isArray(curve) ? [curve.length] : [],
    );
    return sizes[0]! > 0 && sizes.every((size) => size === sizes[0]);
  }, 'Curves do not match.') satisfies z.ZodType<Analysis>;
