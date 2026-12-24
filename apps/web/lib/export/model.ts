import type { Form } from '@resonance/form';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { Piece } from '@/components/scene';
import { materialOf } from '../describe';
import { loadForm } from '../load-form';
import type { Material } from '../materials';

/**
 * Other programs do not know our shaders, so each material is told in the common words of glTF.
 * The colours come from the form itself.
 */
const LOOKS: Record<Material, THREE.MeshPhysicalMaterialParameters> = {
  glass: { roughness: 0.05, metalness: 0, transmission: 0.9, ior: 1.5, thickness: 0.2 },
  metal: { roughness: 0.42, metalness: 1 },
  stone: { roughness: 0.75, metalness: 0 },
  ink: { roughness: 0.4, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12 },
};

export function toModel(form: Form, material: Material, title: string, maker: string): THREE.Mesh {
  const { positions, normals, colours, time, index } = form.levels[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  // The moment of the track that each point stands for, for anyone who wants to animate it.
  geometry.setAttribute('_moment', new THREE.BufferAttribute(time, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const look = new THREE.MeshPhysicalMaterial({ ...LOOKS[material], vertexColors: true });
  look.name = material;
  const mesh = new THREE.Mesh(geometry, look);
  mesh.name = title;
  mesh.userData = { title, maker, family: form.family, formVersion: form.version };
  return mesh;
}

export const fromModel = async (mesh: THREE.Mesh): Promise<ArrayBuffer> =>
  (await new GLTFExporter().parseAsync(mesh, { binary: true })) as ArrayBuffer;

/** The piece as a GLB file, for 3D programs. */
export async function castModel(piece: Piece, title: string, maker: string): Promise<Blob> {
  const form = await loadForm(piece);
  const mesh = toModel(form, materialOf(form.family, piece.material ?? null), title, maker);
  try {
    return new Blob([await fromModel(mesh)], { type: 'model/gltf-binary' });
  } finally {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
}
