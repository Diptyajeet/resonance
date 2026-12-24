import { generateForm, type Family } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import { upTo, type GrowthStage } from './growth';

export interface FormRequest {
  /** Address of the analysis. */
  analysis: string;
  family: Family;
  /** Shows the form as it was after this stage. Leave out for the finished form. */
  stage?: GrowthStage;
}

self.onmessage = async ({ data }: MessageEvent<FormRequest>) => {
  try {
    const answer = await fetch(data.analysis);
    if (!answer.ok) throw new Error(`The analysis could not be loaded (${answer.status}).`);
    const { analysis } = (await answer.json()) as { analysis: Analysis };
    const form = generateForm({
      analysis: data.stage ? upTo(analysis, data.stage) : analysis,
      family: data.family,
      seed: analysis.source.sha256,
    });
    const buffers = form.levels.flatMap((mesh) => Object.values(mesh).map((part) => part.buffer));
    self.postMessage({ form }, { transfer: [...buffers, form.path.buffer, form.turn.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
