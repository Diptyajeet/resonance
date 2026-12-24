'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three/webgpu';
import { listenToGallery } from '@/lib/gallery/hand';
import type { Stand } from '@/lib/gallery/tile-mesh';
import { World, type FloorPlan } from '@/lib/gallery/world';
import { createPipeline, createRenderer } from '@/lib/render';
import { Governor, TIERS, type Tier } from '@/lib/tiers';

/** What the page can ask of the gallery once it runs. */
export interface GalleryControls {
  visit: (id: string, at: { x: number; y: number }) => void;
  stepBack: () => void;
  walk: (x: number, z: number) => void;
  zoom: (factor: number) => void;
  retry: () => void;
}

export interface GallerySceneProps {
  plan: FloorPlan;
  start: { x: number; y: number; far: number };
  /** A piece to stand in front of from the beginning. */
  first: string | null;
  tier: Tier;
  quiet: boolean;
  forceWebGL: boolean;
  /** Draws every frame and reports what was drawn. For measuring speed. */
  continuous: boolean;
  /** Takes the pointer and the keys. */
  surface: RefObject<HTMLElement | null>;
  labels: RefObject<(HTMLElement | null)[]>;
  controls: RefObject<GalleryControls | null>;
  /** Runs the change behind a short fade, for visitors who asked for less movement. */
  behindFade: (change: () => void) => void;
  onFocus: (stand: Stand | null) => void;
  onTrouble: (trouble: boolean) => void;
  onReady: (backend: string) => void;
  onSlow?: (tier: Tier) => void;
  onLost: () => void;
}

function Room(props: GallerySceneProps) {
  const { plan, start, first, tier, quiet, continuous, surface, labels, controls } = props;
  const { behindFade, onFocus, onTrouble, onReady, onSlow, onLost } = props;
  const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
  const { scene, size, invalidate } = useThree();
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const world = useRef<World>(null);
  const governor = useRef(new Governor());
  const frames = useRef(0);
  const pipeline = useMemo(
    () => createPipeline(renderer, scene, camera, tier),
    [renderer, scene, camera, tier],
  );
  useEffect(() => () => pipeline?.dispose(), [pipeline]);

  // Built once for each renderer. The tier can change later without starting again.
  const firstTier = useRef(tier);
  useEffect(() => {
    const created = new World(scene, renderer, plan, start, firstTier.current, {
      onFocus,
      onTrouble,
      invalidate,
    });
    world.current = created;
    if (first) created.visit(first, start, true);
    invalidate();
    return () => {
      world.current = null;
      created.dispose();
    };
  }, [scene, renderer, plan, start, first, onFocus, onTrouble, invalidate]);

  useEffect(() => world.current?.setTier(tier), [tier]);
  useEffect(() => {
    world.current?.setLabels(labels.current.filter((label) => label !== null));
  }, [labels]);

  useEffect(() => {
    const go = (change: (to: World, jump: boolean) => void) => {
      const run = () => world.current && change(world.current, quiet);
      if (quiet) behindFade(run);
      else run();
    };
    controls.current = {
      visit: (id, at) => go((to, jump) => to.visit(id, at, jump)),
      stepBack: () => go((to, jump) => to.stepBack(jump)),
      walk: (x, z) => world.current?.walk(x, z),
      zoom: (factor) => world.current?.zoom(factor, null),
      retry: () => world.current?.retry(),
    };
    const element = surface.current;
    const to = world.current;
    if (!element || !to) return;
    return listenToGallery({
      element,
      camera,
      world: to,
      quiet,
      onChoose: ({ piece }) => controls.current?.visit(piece.id, piece),
      onLeave: () => controls.current?.stepBack(),
    });
  }, [controls, surface, camera, quiet, behindFade, plan, start, first]);

  useEffect(() => {
    let current = true;
    renderer.onDeviceLost = () => {
      if (current) onLost();
    };
    return () => {
      current = false;
    };
  }, [renderer, onLost]);

  useFrame((_, delta) => {
    const place = world.current;
    if (!place) return;
    // Less movement asked for: keys and the wheel still work, but arrive at once.
    const busy = place.step(quiet ? 10 : Math.min(delta, 0.1), camera, size);
    renderer.info.reset();
    if (pipeline) pipeline.render();
    else renderer.render(scene, camera);
    if (busy) invalidate();
    frames.current += 1;
    // The first frames compile shaders and wait for the first squares.
    if (frames.current < 6) invalidate();
    if (frames.current === 6) place.prepared();
    if (frames.current >= 6 && place.count > 0) {
      const { isWebGPUBackend } = renderer.backend as { isWebGPUBackend?: boolean };
      onReady(isWebGPUBackend ? 'webgpu' : 'webgl');
    }
    if (continuous) {
      const { render, memory } = renderer.info;
      const { drawCalls: calls, triangles } = render;
      const { geometries, textures } = memory;
      Object.assign(window, {
        gallery: {
          calls,
          triangles,
          geometries,
          textures,
          pieces: place.count,
          busy: place.busy,
          controls: controls.current,
        },
      });
    }
    if (frames.current > 40) {
      const lower = governor.current.watch(tier, delta * 1000);
      if (lower) onSlow?.(lower);
    }
  }, 1);
  return null;
}

export default function GalleryScene(props: GallerySceneProps) {
  const { post, pixelRatio } = TIERS[props.tier];
  return (
    <Canvas
      key={post ? 'post' : 'plain'}
      frameloop={props.continuous ? 'always' : 'demand'}
      dpr={[1, pixelRatio]}
      camera={{ fov: 30, near: 0.2, far: 160 }}
      gl={async ({ canvas }) =>
        (await createRenderer(canvas as HTMLCanvasElement, props.tier, props.forceWebGL)) as never
      }
    >
      <Room {...props} />
    </Canvas>
  );
}
