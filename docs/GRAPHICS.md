# Graphics

## Glass (`apps/web/lib/glass.ts`)

One geometry is drawn twice.

1. **Inner layer.** The far walls of the glass. Colour follows Beer's law: the longer the path through the glass, the deeper the colour. Thin parts are partly see-through
2. **Outer layer.** A transmissive surface that bends the picture of the inner layer and reflects the light cards

Interpolated values are clamped. With anti-aliasing, thickness can fall below zero at thin edges, and negative glass amplifies light. That caused bright coloured flares in rounds 1 and 2.

## Room (`apps/web/lib/room.ts`)

- **Light cards:** a small scene of bright panels, turned into an environment map once at start
- **Wall:** one soft pool of light that fades out before the floor
- **Floor:** the scene is drawn again from below, then blurred with a spiral of samples that is turned differently at each pixel

## After drawing

Soft bloom, tone mapping, then FXAA.

## Tiers (`apps/web/lib/tiers.ts`)

| | High | Medium | Low |
|---|---|---|---|
| Pixel ratio, at most | 2 | 1.5 | 1 |
| Reflection size | 60% | 35% | 20% |
| Reflection samples | 24 | 14 | 8 |
| Multisampling | 4x | 4x | off |
| Bloom | yes | yes | no |

`?tier=low` and `?renderer=webgl` select these by hand. Automatic choice comes in M2.

## Checked with this renderer (three 0.188)

`reflector`, `pass`, `RenderPipeline`, `BloomNode`, `FXAANode`, `PMREMGenerator` and physical transmission all draw on WebGPU and on WebGL 2. The frame looks the same on both.

React Three Fiber still uses `THREE.Clock`, which prints a deprecation warning.
