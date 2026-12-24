# What each part of a sculpture means

Every feature below comes from a saved measurement. The code is in `packages/form/src`.

## Ribbon

| You see | It comes from | Code |
|---|---|---|
| Position along the ribbon | Time. One end is the start and the other is the end | `ribbon.ts` |
| Number of turns | Tempo: 1.25 turns at 60 BPM, up to 4.2 at 170. An unclear pulse gives one slow sweep | `turns` |
| Ridges across the face | Beats, one each. Taller means a stronger hit, scaled by how percussive the track is. No clear pulse, no ridges | `ridge` |
| Wide or narrow | Energy of the section, plus the energy of the moment | `width` |
| Loops that stand up and reach out | Sections with more energy than the rest of the track | `reach`, `tilt` |
| Loops that lean the same way | Sections that sound alike, such as a returning chorus | `leans` |
| Thickness | Bass | `thickness` |
| Twist | Harmonic tension: how far the notes stray from the key | `twist` |
| Main colour | The track's notes, averaged on the circle of fifths | `colour.ts`, `homeHue` |
| Shifts of colour | The strongest note at each moment | `colourAlong` |
| Depth of colour | How clear the pitch is | `colourAlong` |
| Lightness | Brightness of the sound | `colourAlong` |

**Not from the music:** the direction the ribbon starts in, taken from the file's hash. The view is turned so the shown moment faces you.

**Light inside the glass** marks the moment being shown. In the style frame that is the strongest beat of the most intense section.
