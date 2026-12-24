# What each part of a sculpture means

Every feature comes from a saved measurement. The code is in `packages/form/src`. In the site, "Read the form" shows the main ones on the piece.

## Shared by all families

| You see | It comes from | Code |
|---|---|---|
| Main colour | The track's notes, averaged on the circle of fifths | `colour.ts`, `homeHue` |
| Shifts of colour | The strongest note at each moment | `colourAlong` |
| Depth of colour | How clear the pitch is | `colourAlong` |
| Lightness | Brightness of the sound | `colourAlong` |
| Light on the piece | The moment being heard | `apps/web/lib/live.ts` |
| Swelling around the light | Live bass and loudness | `apps/web/lib/live.ts` |

**Not from the music:** the direction a form starts in and the chips in the stone. Both come from the file's hash.

## Which family a track gets (`family.ts`)

| Family | Material | Suits |
|---|---|---|
| Ribbon | Glass | A steady pulse at a middle tempo |
| Bloom | Ink (black lacquer) | Slow music with soft attacks |
| Monolith | Stone | Heavy bass and hits, dark sound |
| Swarm | Metal | Many quick, bright sounds |

## Ribbon: time runs along it

| You see | It comes from |
|---|---|
| Number of turns | Tempo. An unclear pulse gives one slow sweep |
| Ridges across the face | Beats, one each. Taller means stronger |
| Wide or narrow | Energy of the section and the moment |
| Loops that stand up and reach out | Sections stronger than the rest |
| Loops that lean the same way | Sections that sound alike |
| Thickness | Bass |
| Twist | Notes that stray from the key |

## Bloom: time spreads from its heart

| You see | It comes from |
|---|---|
| Petals, inner to outer | Bars of four beats, or equal parts when the pulse is unclear |
| Length and width of a petal | Energy |
| Four ribs on a petal | The beats of its bar |
| Thickness | Bass |
| Curl | Notes that stray from the key |

## Monolith: time climbs it

| You see | It comes from |
|---|---|
| Blocks | Sections |
| Size of a block | Energy of the section |
| Blocks that face the same way | Sections that sound alike |
| Twelve sides, near or far | Strength of the twelve notes, in circle-of-fifths order |
| Grooves | One for every four beats, or more in long tracks. Deeper means stronger |
| Depth from front to back | Bass |
| Rough or smooth | Roughness of the sound |

## Swarm: time flies through it

| You see | It comes from |
|---|---|
| Blades | Sounds that strike, one each. Louder is longer. Calm tracks are filled in with small blades |
| Length of the turn | Tempo |
| Height and fullness | Energy of the section |
| Thickness of a blade | Bass |
| Scattered headings | Notes that stray from the key |
