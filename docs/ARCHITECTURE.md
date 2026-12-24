# Architecture

```text
seed track -> audio service -> analysis (JSON) -> form (worker) -> sculpture
     |                                                               ^
     +--------> player --> audio clock, live meter ------------------+
```

| Part | Does |
|---|---|
| `services/audio` | Python. Composes the seed tracks and measures any track |
| `packages/shared` | Types generated from the audio service |
| `packages/form` | Turns an analysis into meshes. No browser or graphics code |
| `apps/web` | Next.js site: pages, player, 3D view |

The site has no server code yet. Every page is built ahead of time from `apps/web/public/tracks`.

## One clock

`lib/player.ts` owns the time. It reads the audio element's position and takes away the delay before sound reaches the ears. Everything drawn asks the player. Nothing counts its own time, so nothing can drift.

- **Slow movement** (turning, the travelling light) comes from the saved analysis and the clock
- **Fast movement** (swelling, brightness) comes from an audio worklet, `public/audio/meter.worklet.js`, about 170 times a second

Readings carry the audio clock's time. The frame loop picks the newest one that has already been heard. They travel through shared memory, or as messages if the browser refuses to share. Shared memory needs the two headers in `next.config.ts`. They also mean that any file from another site must allow being embedded.

## A frame

1. `lib/motion.ts` reads the player and works out light, swell and angle
2. The values go into a few numbers shared by all materials of the piece (`lib/live.ts`). No React state changes
3. The view asks for another frame only while something moves

## When something fails

| Problem | Result |
|---|---|
| No WebGPU | WebGL 2 |
| No 3D at all, or "Still picture" chosen | A still picture. Playing, moving through the track and the labels still work |
| Graphics context lost | Starts again once, then the still picture |
| Frames too slow | One tier down |
| No sound meter | Music and planned movement go on without live swelling |
