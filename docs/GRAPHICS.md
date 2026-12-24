# Graphics

All materials are in `apps/web/lib/materials.ts`. They share the values in `lib/live.ts`.

## Glass

One geometry is drawn twice.

1. **Inner layer.** The far walls of the glass. Colour follows Beer's law: the longer the path through the glass, the deeper the colour. Thin parts are partly see-through
2. **Outer layer.** A transmissive surface that bends the picture of the inner layer and reflects the light cards

Interpolated values are clamped. With anti-aliasing, thickness can fall below zero at thin edges, and negative glass amplifies light. That caused bright coloured flares in rounds 1 and 2.

## Room (`apps/web/lib/room.ts`)

- **Light cards:** a small scene of bright panels, turned into an environment map once at start
- **Wall:** one soft pool of light that fades out before the floor
- **Floor:** the scene is drawn again from below, then blurred with a spiral of samples that is turned differently at each pixel

## Gallery (`apps/web/lib/gallery`)

- **Far pieces:** the simplest version of each form, joined into one mesh for each square of the floor. One shader imitates all four materials under one lamp
- **Reflections:** the same mesh, mirrored under the floor and fading with height
- **Pools of light:** added to the black floor, without lamps
- **Close pieces:** the full form in its real material, 8, 6 or 3 of them for High, Medium and Low. They take over pixel by pixel, so nothing pops or needs sorting
- **Focus:** bending glass, for this piece only
- **In front:** pieces between the visitor and what they look at dissolve

All close materials are drawn once, too small to see, before the gallery appears. Otherwise the first piece of each kind stopped the picture for up to 0.6 s.

## People in a room (`apps/web/lib/lights.ts`)

Everyone is a small warm light beside or behind the piece. Two draw calls hold all of them: the points, and soft discs that always face the camera. In front, they looked like handles on the time line.

- The glow falls off exponentially. A flat middle looked like a coin
- A pulse swells in 0.18 s and sinks in 1.3 s. One person can send one every 0.4 s at most. With reduced motion nothing changes its size
- The floor does not mirror the points, only the glow. Its blur tore something so small into grains

## After drawing

Soft bloom, tone mapping, then FXAA.

## Other materials

- **Stone:** dark rock with thin veins, which lie where a noise field crosses zero. The track's colour lives in the veins
- **Ink:** black lacquer. Colour shows where the surface turns away
- **Metal:** brushed, coloured in the metal as anodising does

## Tiers (`apps/web/lib/tiers.ts`)

| | High | Medium | Low |
|---|---|---|---|
| Pixel ratio, at most | 2 | 1.5 | 1 |
| Mirror floor | 60% size, 24 samples | 35% size, 14 samples | none |
| Multisampling | 4x | 4x | the browser's own |
| Bloom and FXAA | yes | yes | no |

The fifth choice, "Still picture", never starts 3D.

**Automatic choice:** small touch screens start at Low, everything else at Medium. With WebGPU, one timed frame decides if High is possible. If more than 40% of 90 frames take longer than 24 ms, the view steps down. It never steps up while running, because browsers hide spare time behind the screen's refresh rate.

`?tier=low` and `?renderer=webgl` select these by hand.

## Checked with this renderer (three 0.188)

`reflector`, `pass`, `RenderPipeline`, `BloomNode`, `FXAANode`, `PMREMGenerator` and physical transmission all draw on WebGPU and on WebGL 2. The frame looks the same on both.

React Three Fiber still uses `THREE.Clock`, which prints a deprecation warning.
