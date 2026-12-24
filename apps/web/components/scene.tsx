'use client';

import { Canvas, extend, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pass, renderOutput } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Form } from '@resonance/form';
import { createGlass, toGeometry } from '@/lib/glass';
import { loadForm } from '@/lib/load-form';
import { createBackdrop, createEnvironment, createFloor, createMount } from '@/lib/room';
import type { SeedSlug } from '@/lib/seeds';
import { TIERS, type Tier } from '@/lib/tiers';

extend(THREE as unknown as Parameters<typeof extend>[0]);

export interface Piece {
  slug: SeedSlug;
  /** The moment being shown, from 0 to 1. */
  moment: number;
  /** Turn around the upright axis, in radians. */
  angle?: number;
}

export interface SceneProps {
  pieces: Piece[];
  tier: Tier;
  forceWebGL?: boolean;
  /** Draws every frame instead of only when something changes. For measuring speed. */
  continuous?: boolean;
  onReady: (backend: string) => void;
  onFail: (reason: unknown) => void;
}

/** Turns the piece so the given moment faces the visitor, slightly to one side. */
function facingAngle(form: Form, moment: number): number {
  const i = Math.round(moment * (form.path.length / 3 - 1)) * 3;
  return Math.atan2(form.path[i + 2]!, form.path[i]!) - Math.PI / 2 + 0.35;
}

/** Where the pin meets the glass: the lowest point close to the piece's centre of weight. */
function restingPoint(form: Form, angle: number): THREE.Vector3 {
  const { positions } = form.levels[1];
  const rest = new THREE.Vector3(0, Infinity, 0);
  for (const reach of [0.3, 0.55, 1.1]) {
    for (let i = 0; i < positions.length; i += 3) {
      const near = Math.hypot(positions[i]!, positions[i + 2]!) < reach;
      if (near && positions[i + 1]! < rest.y) rest.fromArray(positions, i);
    }
    if (rest.y < 0) break;
  }
  return rest.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
}

function Sculpture({ piece, form, x }: { piece: Piece; form: Form; x: number }) {
  const angle = facingAngle(form, piece.moment) + (piece.angle ?? 0);
  const parts = useMemo(() => {
    const glass = createGlass();
    glass.playhead.value = piece.moment;
    const mount = createMount(restingPoint(form, angle));
    return { geometry: toGeometry(form.levels[0]), glass, mount };
  }, [form, piece.moment, angle]);
  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.glass.dispose();
      parts.mount.traverse((item) => {
        if (item instanceof THREE.Mesh) item.geometry.dispose();
      });
    },
    [parts],
  );
  return (
    <group position-x={x}>
      <mesh
        geometry={parts.geometry}
        material={parts.glass.inner}
        rotation-y={angle}
        renderOrder={1}
      />
      <mesh
        geometry={parts.geometry}
        material={parts.glass.outer}
        rotation-y={angle}
        renderOrder={2}
      />
      <primitive object={parts.mount} />
    </group>
  );
}

function Room({ pieces, tier, forms, onReady }: SceneProps & { forms: Form[] }) {
  const gl = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
  const { scene, camera, size, invalidate } = useThree();
  const settings = TIERS[tier];
  const frames = useRef(0);

  const room = useMemo(
    () => ({ floor: createFloor(settings.mirror, settings.taps), backdrop: createBackdrop() }),
    [settings],
  );
  const environment = useMemo(() => createEnvironment(gl), [gl]);
  const pipeline = useMemo(() => {
    const view = pass(scene, camera, { samples: settings.samples });
    const image = view.getTextureNode();
    const result = new THREE.RenderPipeline(gl);
    const lit = settings.bloom ? image.add(bloom(image, 0.14, 0.5, 0.9)) : image;
    // Smoothing works on final screen colours, so tone mapping has to happen before it.
    result.outputColorTransform = false;
    result.outputNode = fxaa(renderOutput(lit));
    return result;
  }, [gl, scene, camera, settings]);

  useEffect(() => {
    scene.environment = environment;
    return () => {
      scene.environment = null;
      environment.dispose();
    };
  }, [scene, environment]);
  useEffect(() => () => pipeline.dispose(), [pipeline]);
  useEffect(
    () => () => {
      room.floor.dispose();
      room.floor.mesh.geometry.dispose();
      room.backdrop.geometry.dispose();
    },
    [room],
  );

  useEffect(() => {
    const view = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const wide = pieces.length > 1 ? pieces.length * 2.3 : 2.5;
    const tall = 2.7;
    const half = Math.tan(THREE.MathUtils.degToRad(view.fov / 2));
    const distance = Math.max(tall / (2 * half), wide / (2 * half * aspect));
    view.position.set(0, 0.62, distance + 0.4);
    view.lookAt(0, -0.16, 0);
    view.updateProjectionMatrix();
    invalidate();
  }, [camera, size, pieces.length, invalidate]);

  useFrame(() => {
    pipeline.render();
    // The first frames compile shaders. Two complete frames mean the picture is really there.
    frames.current += 1;
    if (frames.current < 3) invalidate();
    if (frames.current === 3) {
      onReady('isWebGPUBackend' in gl.backend ? 'webgpu' : 'webgl');
    }
  }, 1);

  return (
    <>
      <primitive object={room.backdrop} />
      <primitive object={room.floor.mesh} />
      <primitive object={room.floor.target} />
      <spotLight position={[1.6, 5, 2.4]} angle={0.4} penumbra={0.9} intensity={70} />
      {pieces.map((piece, i) => (
        <Sculpture
          key={piece.slug}
          piece={piece}
          form={forms[i]!}
          x={(i - (pieces.length - 1) / 2) * 2.3}
        />
      ))}
    </>
  );
}

export default function Scene(props: SceneProps) {
  const [forms, setForms] = useState<Form[]>();
  const { onFail } = props;
  const slugs = props.pieces.map((piece) => piece.slug).join();
  useEffect(() => {
    let current = true;
    Promise.all(slugs.split(',').map((slug) => loadForm(slug as SeedSlug))).then(
      (loaded) => current && setForms(loaded),
      (error: unknown) => current && onFail(error),
    );
    return () => {
      current = false;
    };
  }, [slugs, onFail]);

  if (!forms) return null;
  return (
    <Canvas
      frameloop={props.continuous ? 'always' : 'demand'}
      shadows="percentage"
      dpr={[1, TIERS[props.tier].pixelRatio]}
      camera={{ fov: 26, near: 0.1, far: 60 }}
      gl={async (defaults) => {
        const renderer = new THREE.WebGPURenderer({
          canvas: defaults.canvas as HTMLCanvasElement,
          antialias: false,
          forceWebGL: props.forceWebGL ?? false,
        });
        await renderer.init();
        renderer.toneMapping = THREE.AgXToneMapping;
        renderer.toneMappingExposure = 1.15;
        return renderer as never;
      }}
    >
      <Room {...props} forms={forms} />
    </Canvas>
  );
}
