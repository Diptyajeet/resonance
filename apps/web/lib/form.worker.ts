import { generateForm } from '@resonance/form';
import { SEEDS, type SeedSlug } from './seeds';

self.onmessage = ({ data }: MessageEvent<SeedSlug>) => {
  const { analysis } = SEEDS[data];
  const form = generateForm({ analysis, family: 'ribbon', seed: analysis.source.sha256 });
  const buffers = form.levels.flatMap((mesh) => Object.values(mesh).map((part) => part.buffer));
  self.postMessage(form, { transfer: [...buffers, form.path.buffer] });
};
