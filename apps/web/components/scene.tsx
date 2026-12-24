'use client';

import type { Family, Form } from '@resonance/form';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { pass, renderOutput, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createLive } from '@/lib/live';
import { loadForm } from '@/lib/load-form';
import { createMaterial, toGeometry, USUAL } from '@/lib/materials';
import { Motion, type Hand } from '@/lib/motion';
import type { Player } from '@/lib/player';
import {
  createBackdrop,
  createEnvironment,
  createFloor,
  createMount,
  createPlinth,
  FLOOR,
  PLINTH,
} from '@/lib/room';
import { Governor, TIERS, type Tier } from '@/lib/tiers';
import { listenToHand } from '@/lib/touch';

export interface Piece {
  slug: string;
  family: Family;
  /** The moment being shown before anything is played, from 0 to 1. */
  moment: number;
  duration: number;
}

export interface SceneProps {
  pieces: Piece[];
  tier: Tier;
  /** Plays the first piece. Without it, the pieces only stand there. */
  player?: Player;
  /** Reduced motion: nothing turns or swells. The light still follows the music. */
  quiet: boolean;
  forceWebGL?: boolean;
  /** Draws every frame instead of only when something changes. For measuring speed. */
  continuous?: boolean;
  /** Elements to keep on top of the first piece's features. */
  markers?: RefObject<(HTMLElement | null)[]>;
  onReady: (backend: string, gpuTime: number | null) => void;
  onSlow?: (tier: Tier) => void;
  onLost: () => void;
  onFail: (reason: unknown) => void;
}

const GAP = 2.05;

/** Where the pin meets the piece: the lowest point close to its centre of weight. */
function restingPoint(form: Form): THREE.Vector3 {
  const { positions } = form.levels[1];
  const rest = new THREE.Vector3(0, Infinity, 0);
  for (const reach of [0.3, 0.55, 1.1]) {
    for (let i = 0; i < positions.length; i += 3) {
      const near = Math.hypot(positions[i]!, positions[i + 2]!) < reach;
      if (near && positions[i + 1]! < rest.y) rest.fromArray(positions, i);
    }
    if (rest.y < 0) break;
  }
  return rest;
}

function lowest(form: Form): number {
  const { positions } = form.levels[1];
  let low = 0;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]!);
  return low;
}

interface SculptureProps {
  piece: Piece;
  form: Form;
  x: number;
  quiet: boolean;
  player?: Player;
  markers?: SceneProps['markers'];
  light: { value: number };
  measured?: boolean;
}

function Sculpture({ piece, form, x, quiet, player, markers, light, measured }: SculptureProps) {
  const { camera, size, invalidate, gl, scene } = useThree();
  const turning = useRef<THREE.Group>(null);
  const hand = useRef<Hand>({ yaw: 0, pitch: 0, scrub: null });
  const parts = useMemo(() => {
    const live = createLive();
    const mount = form.stand === 'pin' ? createMount(restingPoint(form)) : createPlinth();
    return {
      live,
      motion: new Motion(form, piece, live, quiet, player),
      geometry: toGeometry(form.levels[0]),
      body: new THREE.Mesh(toGeometry(form.levels[1])),
      materials: createMaterial(USUAL[form.family], live),
      mount,
      height: form.stand === 'pin' ? 0 : FLOOR + PLINTH - lowest(form),
    };
  }, [form, piece, quiet, player]);

  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.body.geometry.dispose();
      for (const material of parts.materials) material.dispose();
      parts.mount.traverse((item) => {
        if (!(item instanceof THREE.Mesh)) return;
        item.geometry.dispose();
        item.material.dispose();
      });
    },
    [parts],
  );

  useEffect(() => player?.subscribe(invalidate), [player, invalidate]);

  useEffect(() => {
    if (!player) return;
    return listenToHand({
      canvas: gl.domElement,
      camera,
      body: parts.body,
      form,
      hand: hand.current,
      onChange: invalidate,
      onScrub: (moment, done) => {
        // The first touch starts the clock of a piece that has not been played yet.
        player.seek(moment * player.duration);
        if (done && player.getState() === 'idle') void player.play();
      },
    });
  }, [player, gl, camera, parts, form, invalidate]);

  const spot = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    const group = turning.current;
    if (!group) return;
    const { motion, body } = parts;
    if (motion.step(Math.min(delta, 0.1), hand.current)) invalidate();
    group.rotation.y = motion.angle;
    group.updateWorldMatrix(true, true);
    body.matrixWorld.copy(group.matrixWorld);
    if (!player) return;
    if (measured) {
      // Read by scripts/bench-sync.mjs.
      const reading = player.reading();
      const loud = reading ? reading.low + reading.mid + reading.high : 0;
      const shown = motion.shown * player.duration;
      Object.assign(window, {
        drawn: { shown, heardAt: player.heardAt(), at: reading?.at ?? 0, loud },
      });
    }

    light.value = motion.wakefulness;
    scene.environmentIntensity = 0.35 + 0.65 * motion.wakefulness;
    aim(camera as THREE.PerspectiveCamera, size, 1, motion.tilt);
    markers?.current.forEach((marker, i) => {
      const feature = form.features[i];
      if (!marker || !feature) return;
      spot.fromArray(feature.point).applyMatrix4(group.matrixWorld);
      // Markers on the far side fade, so they do not seem to lie on the front.
      const far = spot.z < -0.15;
      spot.project(camera);
      const left = ((spot.x + 1) / 2) * size.width;
      const top = ((1 - spot.y) / 2) * size.height;
      marker.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      marker.style.opacity = far ? '0.45' : '1';
    });
  });

  return (
    <group position-x={x}>
      <group ref={turning} position-y={parts.height}>
        {parts.materials.map((material, i) => (
          <mesh
            key={i}
            geometry={parts.geometry}
            material={material}
            renderOrder={i + 1}
            // The live swell can move points slightly past the resting bounds.
            frustumCulled={false}
          />
        ))}
        {form.stand === 'pin' && <primitive object={parts.mount} />}
      </group>
      {form.stand === 'base' && <primitive object={parts.mount} />}
    </group>
  );
}

function aim(
  camera: THREE.PerspectiveCamera,
  size: { width: number; height: number },
  count: number,
  tilt: number,
) {
  const aspect = size.width / size.height;
  const wide = count > 1 ? count * GAP : 2.5;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distance = Math.max(2.7 / (2 * half), wide / (2 * half * aspect)) + 0.4;
  const rise = Math.atan2(0.78, distance) + tilt;
  // Never below the floor.
  const height = Math.max(FLOOR + 0.12, -0.16 + Math.sin(rise) * distance);
  camera.position.set(0, height, Math.cos(rise) * distance);
  camera.lookAt(0, -0.16, 0);
}

function Room(props: SceneProps & { forms: Form[] }) {
  const { pieces, forms, tier, onReady, onSlow, onLost } = props;
  const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
  const { scene, camera, size, invalidate } = useThree();
  const settings = TIERS[tier];
  const frames = useRef(0);
  const governor = useRef(new Governor());

  const light = useMemo(() => uniform(1), []);
  const backdrop = useMemo(() => createBackdrop(light), [light]);
  const floor = useMemo(
    () => createFloor(light, settings.mirror, settings.taps),
    [light, settings],
  );
  const environment = useMemo(() => createEnvironment(renderer), [renderer]);
  const pipeline = useMemo(() => {
    if (!settings.post) return null;
    const view = pass(scene, camera, { samples: settings.samples });
    const image = view.getTextureNode();
    const result = new THREE.RenderPipeline(renderer);
    // Smoothing works on final screen colours, so tone mapping has to happen before it.
    result.outputColorTransform = false;
    result.outputNode = fxaa(renderOutput(image.add(bloom(image, 0.14, 0.5, 0.9))));
    return result;
  }, [renderer, scene, camera, settings]);

  useEffect(() => {
    scene.environment = environment;
    return () => {
      scene.environment = null;
      environment.dispose();
    };
  }, [scene, environment]);
  useEffect(() => () => pipeline?.dispose(), [pipeline]);
  useEffect(
    () => () => {
      floor.dispose();
      floor.mesh.geometry.dispose();
    },
    [floor],
  );
  useEffect(() => () => backdrop.geometry.dispose(), [backdrop]);

  useEffect(() => {
    let current = true;
    renderer.onDeviceLost = () => {
      if (current) onLost();
    };
    return () => {
      current = false;
    };
  }, [renderer, onLost]);

  useLayoutEffect(() => {
    aim(camera as THREE.PerspectiveCamera, size, pieces.length, 0);
    invalidate();
  }, [camera, size, pieces.length, invalidate, tier]);

  useFrame((_, delta) => {
    const before = performance.now();
    if (pipeline) pipeline.render();
    else renderer.render(scene, camera);
    // The first frames compile shaders. Two complete frames mean the picture is really there.
    frames.current += 1;
    if (frames.current < 6) invalidate();
    if (frames.current === 6) {
      const backend = renderer.backend as { isWebGPUBackend?: boolean; device?: GPUDevice };
      if (!backend.isWebGPUBackend || !backend.device) onReady('webgl', null);
      else {
        void backend.device.queue
          .onSubmittedWorkDone()
          .then(() => onReady('webgpu', performance.now() - before));
      }
    }
    if (frames.current > 30) {
      const lower = governor.current.watch(tier, delta * 1000);
      if (lower) onSlow?.(lower);
    }
  }, 1);

  return (
    <>
      <primitive object={backdrop} />
      <primitive object={floor.mesh} />
      <primitive object={floor.target} />
      <spotLight position={[1.6, 5, 2.4]} angle={0.4} penumbra={0.9} intensity={70} />
      {pieces.map((piece, i) => (
        <Sculpture
          key={`${piece.slug}/${piece.family}`}
          piece={piece}
          form={forms[i]!}
          x={(i - (pieces.length - 1) / 2) * GAP}
          quiet={props.quiet}
          player={i === 0 ? props.player : undefined}
          markers={i === 0 ? props.markers : undefined}
          light={light}
          measured={props.continuous}
        />
      ))}
    </>
  );
}

export default function Scene(props: SceneProps) {
  const [forms, setForms] = useState<Form[]>();
  const { onFail, pieces, tier } = props;
  useEffect(() => {
    let current = true;
    Promise.all(pieces.map(({ slug, family }) => loadForm({ slug, family }))).then(
      (loaded) => {
        if (!current) return;
        setForms(loaded);
      },
      (error: unknown) => current && onFail(error),
    );
    return () => {
      current = false;
    };
  }, [pieces, onFail]);

  if (!forms) return null;
  const { post, pixelRatio } = TIERS[tier];
  return (
    <Canvas
      // Low smooths edges in the renderer itself, which can only be chosen when it is created.
      key={post ? 'post' : 'plain'}
      frameloop={props.continuous ? 'always' : 'demand'}
      shadows="percentage"
      dpr={[1, pixelRatio]}
      camera={{ fov: 26, near: 0.1, far: 80 }}
      style={{ touchAction: 'none' }}
      gl={async (defaults) => {
        const renderer = new THREE.WebGPURenderer({
          canvas: defaults.canvas as HTMLCanvasElement,
          antialias: !post,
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
