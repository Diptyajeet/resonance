import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAMILIES, generateForm } from '@resonance/form';
import type { Analysis } from '@resonance/shared';
import type { Mesh, MeshPhysicalMaterial } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { fromModel, toModel } from '../lib/export/model';

// The exporter reads its parts through this, which only browsers have.
vi.stubGlobal(
  'FileReader',
  class {
    result?: ArrayBuffer;
    onloadend?: () => void;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((data) => {
        this.result = data;
        this.onloadend?.();
      });
    }
  },
);

const file = join(process.cwd(), 'public/tracks/slow-glass.json');
const { analysis } = JSON.parse(readFileSync(file, 'utf8')) as { analysis: Analysis };

describe('3D file', () => {
  it.each(FAMILIES)('holds the whole %s, and can be opened again', async (family) => {
    const form = generateForm({ analysis, family, seed: 'a' });
    const data = await fromModel(toModel(form, 'metal', 'Slow Glass', 'Ada'));
    const { scene } = await new GLTFLoader().parseAsync(data, '');
    const mesh = scene.children[0] as Mesh;
    const { attributes, index } = mesh.geometry;
    expect(attributes.position!.array).toEqual(form.levels[0].positions);
    expect(attributes.color!.array).toEqual(form.levels[0].colours);
    expect(attributes._moment!.array).toEqual(form.levels[0].time);
    expect(index!.array).toEqual(form.levels[0].index);
    expect((mesh.material as MeshPhysicalMaterial).metalness).toBe(1);
    expect(mesh.userData).toMatchObject({ title: 'Slow Glass', maker: 'Ada', family });
  });
});
