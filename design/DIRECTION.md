# Design direction — locked

Every value here was **measured from a real browser**, not guessed. Do not substitute a value
that "looks about right" — if something needs to change, change it here first and say why.

## The idea in one line

A macOS-style desktop on an infinite canvas: neobrutalist windows — hard black border, hard
offset shadow, no blur — floating on a soft warm gradient, opened from a glass dock.

Two references, split by role:

- **yevtam.com → the shell.** Layout, dock, cursor, the fact that the page never scrolls.
- **ajvadlaseen.com → the surface.** Typography, warmth, black borders, hard shadows.

The split matters: hard shadows stay crisp at every zoom level, where `backdrop-filter` glass
costs a full repaint on every pan frame. Glass is allowed **only** on the dock and the top pill,
which are `position:fixed` and never inside the transformed world.

## Type

`Space Grotesk` — 400 / 500 / 700. Self-host via `next/font/local`; never a Google CDN URL
(the last build broke when a versioned gstatic URL 404'd).

| Role | Size | Weight | Line height | Tracking |
|---|---|---|---|---|
| `display` — hero name | `clamp(2.75rem, 6vw, 4.5rem)` | 700 | 0.95 | -0.02em |
| `title` — window titles | 0.9375rem | 500 | 1.2 | -0.005em |
| `heading` — in-window h2 | 1.375rem | 700 | 1.15 | -0.01em |
| `body` | 1rem | 400 | 1.6 | normal |
| `label` — meta, chips | 0.75rem | 500 | 1.3 | 0.04em, uppercase |

Body measure caps at **64ch**. Windows are not wide enough to need more, and text that runs the
full window width is the fastest way to make this look like a wireframe.

### The front page scale

`/` is full-bleed, so the table above — sized for a 560px window — does not reach far enough for
it. These are declared on `.site` in `app/site.css` and apply to that surface only. Both ends of
each clamp are tuned, not just the maximum:

| Token | Value | Why the floor matters |
|---|---|---|
| `--fs-mega` — hero name | `clamp(4rem, 15vw, 10.5rem)` | At 390px the name must still out-weigh the headline, which runs four lines there. A 3.25rem floor lost that fight. |
| `--fs-display` — hero headline | `clamp(1.625rem, 4.2vw, 3.75rem)` | Its first floor (2.25rem) made a five-line paragraph heavier than the name on a phone. |
| `--fs-heading` — section h2 | `clamp(1.375rem, 2.6vw, 2.25rem)` | Matches the in-window heading at its floor, so the two surfaces agree where they meet. |
| `--fs-body` | `1.0625rem` | A step up from the résumé's 1rem. Part of this page's brief is readers who are not squinting at interfaces all day. |

## Colour — the `cream` theme (default)

```css
--canvas-base:    #F7F5EE;   /* warm off-white, the world's floor */
--canvas-glow:    rgba(255,255,255,0.75);
--canvas-grid:    rgba(22,22,22,0.055);

--surface:        #FFFFFF;   /* window body */
--surface-alt:    #FDF7C4;   /* window title bar — measured from ajvad --background */
--surface-sunken: #F4F2EA;

--ink:            #161616;   /* measured: yevtam --page-fg */
--ink-muted:      rgba(22,22,22,0.62);
--ink-subtle:     rgba(22,22,22,0.45);

--accent:         #FACC00;   /* measured: ajvad --main / --chart-1 */
--accent-ink:     #161616;   /* text on accent — never white, fails contrast badly */

--border:         #161616;
--border-width:   2px;
--shadow-hard:    4px 4px 0 0 var(--border);
--shadow-hard-lg: 6px 6px 0 0 var(--border);
```

Canvas background reproduces yevtam's construction, warmed:

```css
background:
  radial-gradient(circle at 50% 8%,  rgba(255,255,255,0.75), transparent 34%),
  radial-gradient(circle at 20% 18%, rgba(255,255,255,0.35), transparent 28%),
  linear-gradient(180deg, #FBFAF6 0%, #F7F5EE 36%, #F1EFE6 100%);
```

**`--accent` is a highlight, not a surface.** Hold it to roughly 5% of pixels: the active dock
indicator, focused window title bar, link underlines, the focus ring. A window filled with
`#FACC00` reads as a warning, not a brand.

### Theme contract

Every theme **must** define all of the tokens above. `--border` is a *token*, never the literal
`#000` — pure black borders are correct in `cream` and wrong in Mocha or Dracula. `--accent-ink`
is per-theme too, because whether text on the accent should be light or dark flips between them.

`scripts/check-contrast.mjs` enforces ≥ 4.5:1 for every `--ink*` on every `--surface*` (and
`--raised`), in every theme, the Lab's two palettes included: 20 in all. It reads computed
colours off the live page in the server's cached Chromium, and it **fails when it finds no
browser** rather than skipping (`CONTRAST_SKIP=1` is the one deliberate way past). Do not eyeball
this — 20 themes is far past what eyes catch, and the last build shipped a token at 4.23:1.

### The contributions calendar on `/`

The one place the site borrows someone else's palette: Aahil asked for "the classic github look"
(27 Nov), so the squares are GitHub's own greens, picked by the theme's `dark` flag (the one
`withLabTokens` reads). The frame around them stays the site's: 2px `--border`, hard offset.

| Level | 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| Light themes | `#ebedf0` | `#9be9a8` | `#40c463` | `#30a14e` | `#216e39` |
| Dark themes | `#161b22` | `#0e4429` | `#006d32` | `#26a641` | `#39d353` |

- **Width:** the block is as wide as `.wrap`'s content box, like the project cards above it
  (Aahil, 27 Nov: centred, and not "smaller than rest of the site").
- **Squares:** GitHub's proportions, 10 on a 13 step with radius 2, scaled so the year fills the
  block's inner width. Never under 10px: where it would be, the grid is 1:1 and scrolls sideways,
  opening on the newest weeks, its left edge faded over 32px so no label is sliced. The heading is a card heading, 1.375rem (1.1875rem at ≤ 560px).
  Each carries
  GitHub's inner 1px outline, built the way GitHub builds it, from the ink: `--ink` at 6% on
  light themes and 10% on dark ones. GitHub's dark `#161b22` is within 1.1:1 of several dark
  surfaces here (Mocha 1.01:1), and the outline is what keeps an empty day visible: the empty
  level reaches ≥ 1.1:1 against the surface by its fill or its outline in all 18 themes (lowest
  1.14:1, One Dark). The greens are not text, so they are held to that, not to 4.5:1.
- **Labels:** months across the top, Mon / Wed / Fri down the side, "Less … More" under the
  right edge, all at 0.8125rem, the page's meta size, in `--ink-subtle`, as GitHub sets them.
- **Hover:** a dark tooltip above the square, GitHub's: `#24292f` on light themes, `#3d444d` on
  dark ones, white 0.8125rem text, 6px radius, a 5px caret. The hovered square gets a 1.5px `--ink`
  ring. No animation: it moves from square to square with the pointer, as GitHub's does. It stays
  inside the block's frame, sliding its caret rather than clipping at either end.

## Geometry

```css
--radius-window: 12px;
--radius-chip:   8px;
--radius-pill:   999px;

--dock-size:     54px;   /* measured from yevtam */
--dock-gap:      6px;    /* measured */
--dock-radius:   23.5%;  /* measured — percentage radius, the macOS squircle */
--dock-bottom:   28px;   /* yevtam uses 102px; too high once windows exist */
--dock-pad:      12px;
--dock-panel-r:  22px;   /* measured */
```

Window default size `560×420`, min `320×240`.

## Motion

One easing for everything that decelerates: `cubic-bezier(0.16, 1, 0.3, 1)` — measured from
yevtam's dock. Durations: 450ms dock width, 320ms window open/close, 180ms hover.

Dock click bounce, measured from yevtam's GSAP timeline:
`scale 1.08 / y -2` (140ms) → `scale 0.98 / y 1` (120ms) → `scale 1 / y 0` (180ms).

**The door to the Lab** (plan PR 16; Aahil, 28 Nov: animated). From the canvas's Lab window, a link
grows the window from its own screen rect to fill the screen, where it becomes Lab Dark's ground
(`#0B0B0A`, the Lab's default), **380ms** on the one easing, its snapshot crossfading on the same
curve; then the Lab loads and the two pages crossfade in **180ms**: 560ms in all. Back to the desk
plays it in reverse: the Lab crossfades into that ground on the canvas, and once the desk has
restored its cards and camera the ground shrinks back into the window's rect. View Transitions
(same-document for the morph, cross-document for the crossfade), a plain navigation where they are
missing; no library on the canvas. Under reduced motion it is the crossfade alone, at most 120ms.
Code copy: `DOOR` in `lib/motion/tokens.ts`.

**Reduced motion** collapses all of it to opacity-only, and kills pan momentum. One owner:
`lib/motion/reduced.ts`. Not a branch scattered per component — that is how the last build
produced a hydration mismatch (React #418).

## Cursor

Copy yevtam's gate exactly; it is the correct one:

```css
@media (hover: hover) and (pointer: fine) {
  [data-cursor="dot"], [data-cursor="dot"] * { cursor: none !important; }
}
```

7px dot, `position:fixed`, `pointer-events:none`, follows with a short lerp. Never on touch.
Native `:focus-visible` rings are untouched — the dot is decoration, not a replacement.

## Sound

Synthesised via Web Audio. **Zero audio files, with one exception: his own recordings** (below). Muted on
arrival. One `AudioContext`, unlocked on first gesture. This must never be startling.

**The one exception: his own recordings.** The Lab's easter egg on his name plays recordings of
his voice (13 of them, sealed in `content/lab/egg/` and served only by `/api/lab/egg`; see "The
name" below). They play through one `<audio>` element (`playClip()` in `lib/audio.ts`), fetched
only by the press that plays each, at 0.6 of Master: a voice recorded on a phone lands near full
scale, and at Master alone it would sit over the cues and the radio. A clip's make-up `gain` from
its manifest (+3.4 dB on the blow) raises that volume, never past 1. **Levels** (Aahil, 28 Nov,
night: "the volume jump is the joke"): 1–9 at −20 LUFS; 10–13 recorded ~25 dB hotter and clipped
on purpose, kept at about −11 LUFS with their distortion; every file's true peak ≤ −1 dBTP. The
synthesised take of the name (Kokoro, #53) is gone (Aahil, 28 Nov, evening: "ditch the name voice
completely").

**Mute and "muted on arrival" are two different things**, and `lib/audio.ts` is the one owner of
both. Arrival leaves the interface cues off (`canvas.sound`), a default nobody chose. **Mute** (the
Lab's Sound menu, beside Master) is a choice, and silences everything: cues, the radio, the noise
and his recordings. A press on his name that plays a recording is the one sound the arrival
default does not block (Aahil, 28 Nov); Mute always does, and the tooltip then says it is muted.
Mute holds for the visit across the Lab's soft navigations and is not stored.

**The Lab's cues** (`point`, `peek`, `turn`, `counter`, `deal`) are voiced under the desk's in the cue
table: none peaks above 0.04, inside the 0.08 ceiling, through the same chain and make-up gain. `peek`
plays for a preview opened by a tap, a click or focus, `turn` for a page turned from the chapter
picker, `counter` and `deal` for the instruments (API.md §7).

**Hover and press** (Aahil, 1 Dec, overturning "no hover sounds in the Lab": "interface sounds dont
work, i want sounds on hover link clicks etc rn its silent"). With Interface sounds on, the Lab sounds
like the desk:

- **Hover:** the pointer arriving on a link, a button, a tab, a switch, the picker or a chip plays the
  hover tick, `point`: the desk's `hover` voice (A4, 90ms), at 0.014 on the Lab's bus. Fine pointers
  only (`(hover: hover) and (pointer: fine)`, a mouse or a pen), never touch and never focus alone; at
  most one every **80ms**, never the same element twice in a row (moving off to bare ground and back
  is a new arrival), and none while the pointer is still, so a page that scrolls or changes under a
  resting pointer is silent. Nothing before the reader's first gesture, so no AudioContext is made before one.
- **Press:** a click on any of those (a pointer or a key) plays the desk's own `click`, through the
  desk's bus. A specific cue answering the same press replaces it, so **no press plays two cues**:
  `peek` for a preview it opened, `turn` for a page turned from the picker, `counter` and `deal` for
  the instruments. His name never cues: its press is the easter egg's, and his voice needs no click.
- **One owner:** `LabCues` (`components/lab/sound/cues.tsx`), mounted from the Lab layout, so every
  cue sounds on a page whose Sound menu was never opened. Its rules are `lib/lab/cues.ts`.

**Why it was silent after #81.** Nothing in the Lab answered a hover or a click: with a mouse, a
preview opens on hover (no `peek`, by design) and a click follows the link, so the only cues a desktop
reader could reach were `turn` from the picker and the instruments'. Rule S had proved `peek` through
a touch-emulated page, a path a mouse never takes.

The Lab's cues take a make-up gain of their own, **2.25** (`LAB_MAKEUP` in `lib/audio.ts`, +7 dB), on a
bus between their voices and the interface bus (Aahil, 30 Nov: "interface sounds arent working").
Without it they reached the speakers at about −28 dBFS, 9 dB under the desk's `open` (−19 dBFS):
the path worked end to end, but under a station they were not there at all. Measured at the speakers
at the default levels (Interface 70, Master 80): `peek` −21.2, `turn` −20.9, `counter` −19.5, `deal`
−20.3 dBFS, the loudest level with the desk's `open` and none above it. Measured the same way on 1 Dec,
two runs: the hover tick `point` −22.8 to −23.1, the `click` −19.4 to −19.7, `peek` −21.1 to −21.3
dBFS. The click sits level with the desk's `open` and the turn of a page, the tick 3–4 dB under it. `check:lab` rule S
holds a click-opened preview's cue, a hover on a body link and a click on a link to ≥ 0.06 (−24.4
dBFS) at the speakers, with the Sound menu never opened on that page load.

**Noise** (the Lab's Sound menu → Noise): five textures synthesised in the browser (`lib/noise.ts`:
Brown, Pink, Rain, Room fan, Waves), on an ambience bus of its own, never the cue bus: texture →
0.8s fade → the Noise level → a limiter (−12 dB, 8:1) → Master and Mute. Each peaks at or under
0.22 at full level, under the 0.25 ceiling.

**Radio or noise, one at a time** (Aahil, 30 Nov: "there is no option to only run either radio or
noise"). Starting a station fades out a noise playing over its 0.8s; starting a noise stops the
station, which pauses as it always has (a stream has no fade of its own). The segmented row carries
the playing meter on the source that sounds, and the menu opens on that source.

**The Lab's Sound menu** is the canvas's, row for row and at its size (292 × 393): Interface sounds,
Ambience, Radio · Noise behind a segmented row (Tracks joins once Aahil approves a list), the mixer
(Master with Mute, then Music, Noise and Interface folded away), and no credit line (Aahil, 30 Nov:
"there is no need to write unnecessary stuff"). It is a drop-down under its pill at every width,
never a sheet, in the Lab's frame (`--raised`, 2px `--box-edge`, the float
offset) instead of the canvas's glass, its smallest text the meta size. The station sounding is
filled `--mark` under `--accent-ink`; the one chosen but silent has a 3px accent edge. A stored "on"
never resumes in the Lab: nothing plays until the reader presses something.

Cue gains stay low — the loudest, `theme`, peaks near 0.08 where its five voices overlap — and
those numbers encode the balance *between* cues. The interface bus then applies a make-up gain of
2.5, so the peak that actually reaches the output is ≈ 0.2. That exists because the mixer's two
halves are different beasts: the music is a mastered track through an `<audio>` element at ~0.4
of full scale, continuous and full band, while a cue is a 1.8kHz-rolled transient lasting a tenth
of a second. Matched by the numbers, they are ~25dB apart to a listener. Change the make-up gain
in `lib/audio.ts`, never the cue table, or the cues drift out of balance with each other.

## The Lab

`/lab` is a reading surface, built from the approved mockup `prototype/lab-v2b/` (#35–#39). Every
value below is from that mockup's `lab.css` or from `prototype/lab-v2b/NEXT.md`, which records
Aahil's decisions of 27 Nov. The code copies are `content/themes.ts` (colour) and
`lib/motion/tokens.ts` (motion). The contract between PRs is `content/lab/API.md`.

### Themes (revised 27 Nov)

Aahil, 27 Nov, on the first build's "Paper | Lab theme" switch and its separate light/dark button:
"bring out all themes that the main site has and a picker like that too … keep lab dark as
default". So the Lab has **one theme picker**, like the canvas's Themes window: Light and Dark
groups with a swatch each, holding the site's 18 and the Lab's two palettes, Lab Light and Lab
Dark, 20 in all, the Lab's own first in each group. A desktop popover under the bar; on a phone a
sheet.

- **The Lab keeps its own choice** (`lab.theme`, `lib/lab/look.ts`), **Lab Dark by default** whatever
  the system prefers. It never reads or writes `canvas.theme`: picking a theme in the Lab changes
  nothing on `/` or the canvas, and picking one there changes nothing here.
- **The Lab's palettes stay Lab-only.** They are `labThemes` in `content/themes.ts`, apart from the
  site's `themes`, so the canvas's Themes window, its dock menu, the command palette, the terminal
  and `/`'s toggle still list exactly 18 and cannot list them by mistake. `allThemes` (20) is read
  by `themeCss()`, the contrast check and the Lab's picker.
- **Every theme keeps the frame language.** One geometry under all 20, so a theme change moves
  nothing: the 2px `--border` frame and a zero-blur offset on every box, window, card, figure and
  panel, title bars, 12px radii (rule K). A site theme draws its rules as the border at 2px
  (`--rule-w: 2px`); a Lab palette draws a 1px `--hair` inside the same edge.
- A theme change crossfades colours in 320ms. With JavaScript off the Lab is Lab Dark.

| Lab palette token | Light | Dark |
|---|---|---|
| `--canvas-base` | `#FAFAF7` | `#0B0B0A` |
| `--surface` | `#FFFFFF` | `#131311` |
| `--raised` | `#F3F2EE` | `#1B1A17` |
| `--ink` / `--ink-muted` / `--ink-subtle` | `#141413` / .70 / .60 | `#EEECE5` / .66 / .54 (lifted in the Lab, below) |
| `--border` | `#262520`, a warm near-black | **`#7F6C45`, brass** (decision 3: "pick brass") |
| `--shadow-ink` | `#B9B4A6`, a softer warm stone | **`#7F6C45`**: frame and offset are one colour, as on the canvas |
| `--hair` | `rgba(20,20,19,.10)` | `rgba(238,236,229,.08)` |
| `--accent` / `--accent-ink` | `#FACC00` / `#141413` | `#F5C518` / `#0B0B0A` |
| `--mark` | `color-mix(#FACC00 55%, #FFF)` | `color-mix(#F5C518 85%, #131311)` |
| `--trail` | `#FACC00` | `rgba(238,236,229,.66)` |
| `--canvas-grid` | `transparent` | `transparent` |

The constants a Lab palette adds in the Lab's CSS, not in `themes.ts` because no other surface
needs them:

| Constant | Light | Dark | Used for |
|---|---|---|---|
| `--border-strong` | `rgba(20,20,19,.18)` | `rgba(238,236,229,.18)` | control hover rings and quiet control edges |
| `--highlight` | `rgba(255,255,255,.9)` | `rgba(255,255,255,.05)` | the 1px inset top light on boxes |
| `--tb-tint` | 16% | 9% | accent mixed into title bars |
| `--focus` | `#141413` (yellow in Light is a fill, never a line) | `#F5C518` | the focus ring |

A site theme's title bar is `color-mix(--accent 25%, --surface)`, 12% on dark themes.

### Contrast on dark grounds (27 Nov)

"Dark mode lacks contrast in places making stuff difficult to read." A dark theme's ink tiers are
tuned for the canvas's windows, where 4.5:1 is the bar; a page of reading needs more. Inside the
Lab, and only there, every dark palette (the 13 site themes and Lab Dark) is lifted to:

| Text | Token | At least |
|---|---|---|
| Body | `--ink` | **10:1** on the page |
| Secondary: meta, captions, the rail, references | `--ink-muted` | **7:1** on the page, a box and a panel |
| The smallest labels | `--ink-subtle` | **5.5:1** likewise |
| A rule that carries meaning, a border | `--rule` (the frame's colour) | **3:1** against its ground |

A tier that already passes keeps its theme's colour; otherwise ink mixes toward white and the
lower tiers toward the lifted ink, by the smallest step that passes (`lib/lab/ink.ts`, which the
Lab layout renders as CSS). Lab Dark's muted ink lands at `#BAB9B3`, its subtle at `#A6A59F`.
Light themes keep their own tiers. The check holds every number (rules 16 and 17).

**Rules that carry meaning** (a quote's edge, the pull-quote, an aside, "What I'd do now") are drawn
in `--rule`, the frame's colour, never the hairline: in Lab Dark the hairline was 1.2:1, and the
pull-quote's rule vanished but for its 48px of accent. Rules that only separate rows stay `--hair`.

**Scrollbars**, on `/lab` only: thin, the thumb `color-mix(--ink 50%, --canvas-base)` on the page's
ground or a transparent track, ≥ 3:1 thumb against track in every theme. `scrollbar-color` plus the
`::-webkit-scrollbar` pseudo-elements for Safari.

### Tokens

Five tokens join every theme (`content/themes.ts`). The Lab's palettes state them outright (above). The
site's 18 derive them by one rule, written once in `withLabTokens`:

| Token | CSS | Light site theme | Dark site theme | For |
|---|---|---|---|---|
| `trail` | `--trail` | the accent | `--ink-muted` | the reading-progress line under the bar |
| `raised` | `--raised` | `--surface` | `--surface` | menus, popovers, panels |
| `shadowInk` | `--shadow-ink` | `--border` | `--border` | the offset shadow's colour |
| `hair` | `--hair` | `--border` | `--border` | the rule between rows |
| `mark` | `--mark` | `color-mix(accent 70%, surface)` | the accent | `<mark>` and selections, under `--accent-ink` |

**The trail** (NEXT shortcut 12, decision 13) is visible in every theme. On a dark ground it is a
2px line of its own under the bar, filling from the left to the dot, so it is held to **3:1 against
the bar's ground** (`--canvas-base`). On a light ground (the light site themes, Lab Light) the bar's edge
is ink, so the trail is the accent, **4px, laid over that edge** (`bottom: -3px`), and read as the edge
changing colour; there it is held to **3:1 against the edge** (`--border`). The contrast check
measures both. `--accent-ink` must reach 4.5:1 on `--mark` too.

### Type

Three families on a Lab page, at most, unless the reader picks a fourth for the text (Aa, below).
Space Grotesk and Caveat are preloaded; Space Mono is `display: optional`. **Caveat swaps in**
(`display: swap`, its small Latin subset preloaded): as `optional` it often missed a first visit's
window, and every date then rendered as 22px of sans beside 13px meta (27 Nov). While it loads,
`'Lab Hand Fallback'` stands in: a local sans at `size-adjust: 62%`, so a date reads at about the
meta size, never as big sans.

| Family | Weight | Only in |
|---|---|---|
| Space Grotesk | 400 / 500 / 700 | everything else, and the reading text by default |
| Space Mono | 400 | `pre, code, kbd, [data-tool-log], [data-num]` |
| Caveat | 500 | `time, [data-annot], [data-dot]`, never more than 8 words |
| Literata (Aa: Serif) | 200–900, roman and italic | the reading text, once a reader picks it. Declared, never preloaded, so it is fetched only then |
| the system's sans (Aa: System) | — | the reading text, once a reader picks it |
| Tiro Devanagari Hindi, Noto Naskh Arabic | 400, 500 | his name's tooltip only (आहिल, اءحل), each subset to the name's glyphs (3.8 and 2.5 KB, OFL, licences in `public/fonts/lab-name/`). Registered through the FontFace API the first time the tooltip opens, so no stylesheet declares them and they count toward no page's three |

**The reading text** is an entry's title, sub-line, lead intro and column. The chrome around it (the
bar, the rail, chips, end headings) stays Space Grotesk in every setting.

| Token | Value | Role |
|---|---|---|
| `--lab-fs-list` | `max(2.5rem, body × 2.35)`: 40px at a 17px body | the home's and a section page's heading (his name, the section's name), on one line at every width. 2.35× the body, between the index-first sites' 1.0–1.5× and the old 3.8–8.6×; 3.08× the 13px meta, which rule 8 asks for |
| `--lab-fs-num` | `clamp(4.5rem, 12vw, 9rem)` | a chapter's faint big number, beside the title: the title leaves it `1.3 × --lab-fs-num` of room, and below 768px (no room) it is dropped, since the picker above says "05 of 08" |
| `--lab-fs-title` | `clamp(2.5rem, 5.2vw, 4rem)` | an entry's title, and the index's, a tag page's and the glossary's. A 2.5rem floor keeps title ÷ meta ≥ 3 on a phone |
| `--lab-fs-h2` | `max(clamp(1.375rem, 2.2vw, 1.75rem), body × 1.3)` | in-body h2, list blocks' titles |
| `--lab-fs-lede` | `max(clamp(1.1875rem, 1.6vw, 1.375rem), body × 1.15)` | ledes, quotes, an essay's opening |
| `--lab-fs-pull` | `var(--lab-fs-lede)` | the pull-quote, **at the lede's size**, never display size (decision 5: "the quotes are too big") |
| `--lab-fs-body` | `1.0625rem` (17px); Aa sets 14–22px | body |
| `--lab-lh-body` | `1.75`; Aa: tight `1.55`, relaxed `1.95` (`1.65` normal on a phone) | body line height (rule 13: ≥ 1.7 on desktop by default) |
| `--lab-fs-meta` | `max(.8125rem, body × .765)`: 13px up to a 17px body | meta, chips, the rail, references |
| `--lab-fs-hand` | `max(1.375rem, body × 1.294)` | Caveat at 500: 22px reads like 17px of Space Grotesk |
| `--lab-fs-code` | `var(--lab-fs-meta)` | code |

The steps above the body follow it, so the hierarchy holds at every size Aa offers: the meta never
drops under 13px, h2 and the lede stay above the body. Rule 8 holds the default page to ≤ 6 sizes,
largest ÷ smallest ≥ 3, smallest ≥ 13px, ≤ 2 sizes in 13–17px, and at 14px and 22px checks that
the hierarchy holds and nothing is under 13px.

### Reader settings (Aa, 27 Nov)

"Font should be configurable not only 3 options … line length should be configurable with options
like keep stuff centre aligned (it will move right panel down) vs this layout option." Aa is a
panel under the bar (a sheet on a phone). Every setting is remembered (`lab.aa`) and applied before
first paint; Reset returns all of them to the defaults.

| Setting | Options | Default |
|---|---|---|
| Text size | 14–22px, in 1px steps, − and + around the value | 17px |
| Font | Sans (Space Grotesk), Serif (Literata), System (the device's sans) | Sans |
| Line spacing | Tight, Normal, Relaxed | Normal |
| Line length | Narrow ≈ 62ch (`32em`), Comfortable ≈ 72ch (`37em`), Wide ≈ 96ch (`47.5em`) | Wide |
| Layout | Side panel (the column and the rail), Centred (the column alone, the rail after the text) | Side panel |

Line length is offered from 700px and Layout from 1200px, the widths where each changes anything.
The measure is in ems of Space Grotesk, rescaled by each font's character width (`--lab-cw`: 1,
.979 for Literata, 1.046 for the system sans, measured on body text), so each length holds its
character count in every font.

### Layout

| Token | Value | Note |
|---|---|---|
| `--lab-measure` | `47.5em`, about **96ch** of Space Grotesk at 17px | Wide, the default (approved with the mockup) |
| Comfortable (Aa) | `37em`, about **72ch** | `data-aa-measure="comfortable"` |
| Narrow (Aa) | `32em`, about **62ch** | `data-aa-measure="narrow"` |
| `--lab-bar-h` | `56px` | the fixed bar |
| `--lab-pad` | `24px` | page side padding |
| `--lab-gutter` | `48px` | between the column and the rail or margin |
| `--lab-rail` | **`272px`, from 1200px** (decision 6) | On this page, Share, Links to this page, Related, Tags |
| `--lab-margin-col` | `280px`, from 1440px | sidenotes' margin on list pages |
| `--lab-edge` | `2px` | every box's edge, in every theme |

- **The rail** (decision 6, revised 27 and 30 Nov). From 1200px, in the Side panel layout, an entry
  is two columns, column plus rail, **centred together** (decision 8; rule C: |left gap − right
  gap| ≤ 24px at 1440 and 1920). **It is there from the first screen.** The first build hid it
  until a quarter screen of scroll; Aahil, seeing it: "the hidden right panel until scroll down
  doesn't make sense". Rules 5 and 7 count the reading column and the bar, not the rail beside them.
- **The rail is compact** (Aahil, 30 Nov: "make the side panel one compact, use icons instead of
  full names"). Sections stand 18px apart. The headings that name a list (On this page, Links to
  this page, Related, Tags) stay words, at the meta size, which is their floor (rule 8), with less
  air: line height 1.3, 0.05em tracking, 6px under. Lists tighten: On this page's links 3px above
  and below, the others' rows 6px apart. A heading or control that an icon says as well is that
  icon, named by `aria-label`.
- **On this page never scrolls** (Aahil, 30 Nov: "on this page section should never be put under a
  scroll bar, every option in it should be visible"). Every heading is listed in full, at every
  height: no scrollbar, no fade, no truncation. When the rail runs out of room the other sections
  give way, never it.
- **The rail never scrolls as one block** ("right panel having scroll bar as a whole is
  irritating, rather break down into sections"). Its box is sticky at
  `top: calc(--lab-bar-h + 24px)`, `min(100vh − bar − 48px, the text's height)` tall. On this page
  and Share take their whole height (grid rows of `max-content`). The sections after them (Links to
  this page, Related, Tags) share what is left: each gets its content's height while all fit, and
  past that the room is shared out evenly (rows of `minmax(heading, max-content)`). So a short
  section never scrolls because a long one is long, a long list scrolls inside its own section, and
  with no room at all a section shrinks to its heading alone. A list that continues fades at that
  edge, and shows whole items only: past the last item wholly in view (or before the first, once
  scrolled) its mask shows nothing, the fade runs over that item's last 20px, and no line is ever cut
  through. A section with nothing in it is not drawn at all, heading included (an entry nothing
  links to has no Links to this page). Related holds up to eight entries.
- **Share** (decision 7, revised 30 Nov: "remove share this page from bottom"): in the rail only,
  one row of icon buttons after On this page, its heading a share icon (the words "Share this page"
  for assistive tech only). Copy link, X, LinkedIn and email, and the device's own Share… where the
  browser has `navigator.share`. Each control is a 32px square chip (44px on a coarse pointer) with
  a 16px inline-SVG icon, an `aria-label`, and a tooltip under it saying the same (`--raised`, the
  2px frame, the chip radius, a 2px offset, meta size). The tooltip opens after 300ms of hover, at
  once on keyboard focus. "Link copied" swaps the link icon for a check and shows in the tooltip,
  140ms crossfade, back after 1.8s. Nothing after the text: no Share block at any width.
- **Centred** (Aa → Layout): the column alone, centred on the page, and the rail a block after the
  text, as below 1200px. Below 1200px the rail is a block after the text, without On this page or
  Share. On entries, sidenotes and the pull-quote sit in the text column.
- **On this page** marks the heading being read: an IntersectionObserver, with the accent bar
  (`inset 2px 0 0 --accent`) sliding between headings.
- **Home and section pages** are one column at `--lab-measure` (plus the page padding) at every
  width, centred, the footer with them (below).

### Home and section pages (1 Dec)

Aahil, 30 Nov: "the labs home page looks shit redesign it from the scratch, same with sections";
after five rounds of mockups, 1 Dec: "a clean index page instead in all formats, chronological
order", and "an option for me to add subtitles to whichever i want … so that i can explain what the
entry is about". Research behind it (11 index-first sites): the list comes first, the heading is
near the body's size, and nothing on the first screen is words about the page.

- **The head.** His name on the home (the Name slot, so the egg works from here), the section's
  name on its page, at `--lab-fs-list`, 700, line height 1, −0.025em. On the home, `homeTitle`
  under it in `--ink-muted` at the body size. The sections as plain links at the body size, 500,
  each with how many entries it holds in `--ink-subtle`; on a section page "All" (`--ink-muted`,
  400) leads them back to the home, and the current section is underlined in the accent, 2px, 6px
  offset. From 900px the links sit right of the heading, aligned to its foot; under 900px under
  it, each a 44px target. A 2px `--box-edge` rule closes the head. No eyebrow, no tagline, no
  thesis, no "New here?".
- **The list.** One list of every published top-level entry, newest first by the day it was
  written, grouped under its year (the year in meta, `--ink-muted`, 500). A row: the date in the
  hand at 22px (without its year, which the group says), the title at the body size, 700, and
  under it the entry's **subtitle** where it has one (meta, `--ink-muted`, wrapping), and on the
  home the section, linked, in meta at the row's right. Rows are separated by the hairline, 13px
  above and below. Under 900px the title takes the row, the date and the section go right.
- **An entry's own entries** (a series' chapters, a study's notes) sit under it, never as rows of
  their own: their dates cluster within days, and as rows they would crowd the top. On the home they
  are one meta line, a chapter by its number (`[data-num]`, its title in the link's label), a note
  by its title; on a section page one per line at the body size in `--ink-muted`, a chapter's
  number or a dot in a 30px column.
- **Every link in a row is an inline link inside its `<li>`**: running text by rules 5, 7 and 14,
  so it needs no 44px box. **Plain at rest** (Aahil approved round 5's plain rows, 1 Dec): no
  underline until hover or focus, then the Lab's (2px, `--ink`). The title's weight and its place
  in the row say it is the link. Rule U, which holds links in prose to a visible underline, skips
  `[data-timeline]` for this reason; everywhere else it holds.
- **Nothing on these pages dates them or counts progress** (H2, H3): no "Latest", no "Newest", no
  "2 of 8". A subtitle is the entry's words, not the page's, and is held by the content rules.
- **No motion of their own.** The rows don't reveal on scroll; a page change is the column's.
- **A short list still fills the screen** (`min-height: 100svh − the bar`), so the footer starts
  below the first screen and its links never crowd the list's (rule 5).

### Windows, cards and the sheet

Previews follow decisions 10 and 11.

| | Value |
|---|---|
| Card (term, tag, ref, link out) | **360px** wide, `max-width: calc(100vw − 32px)` |
| Window (a whole entry) | **460px** wide, height at most **`min(60vh, 500px)`**, scrolling inside |
| Placement | below the link when it fits, else above, else the roomier side with the height capped. **Never over its link.** The link stays clickable. |
| Stack | at most 3, cascading to the right; Esc closes the top one only |
| Phone sheet | pinned to the bottom, one surface: it draws only its top edge (`--lab-edge` solid, plus the mockup's `0 −12px 32px −20px` ink-35% lift, the one blurred shadow, because the sheet is the screen's own edge), at most 55vh for a card and **92vh** for a whole entry, a 44px Close, the tapped words scrolled clear |
| Unfurl card | image (640×336 WebP), favicon (32px), domain, a two-line title, a three-line description; text only when a site has no image |
| Links out | every link to another origin, in a card or on a Lab page (bodies, references, repo and live links, the glossary, Share), and on `/agents` and `/colophon`, opens in a new tab: `target="_blank" rel="noopener noreferrer"` (Aahil, 30 Nov). Links here stay in the tab. One rule, `lib/new-tab.ts` |

### Motion and hover timing

One easing, `cubic-bezier(0.16, 1, 0.3, 1)`. Durations are milliseconds. From NEXT shortcuts 2 and
3; `lib/motion/tokens.ts` is the code copy (`LAB`, `INTENT`).

The hover delay (revised 30 Nov). Aahil: "the hover over link should open preview if hovered for 0.5
seconds not instantly". Shortcut 2's 300ms first open, with the next at 90ms within a 600ms grace,
made previews fire one after another while the pointer crossed a paragraph. Now every preview waits
500ms of rest on its link, the second as much as the first.

| What | Value |
|---|---|
| Hover (or keyboard focus) before a preview opens | **500ms**, every time: no faster follow-up while a preview is open. Moving off sooner opens nothing. A tap or a click opens at once |
| Leaving before a preview closes | **220ms**, cancelled by any re-entry, and never while the pointer moves through the safe triangle toward the window |
| Placement | re-runs on resize and when the window's own content grows |
| A window entering | 180ms; rises 6px and scales from 0.98 at the link's corner; opacity over the first 120ms. A cascaded window enters from the side it steps to |
| A window leaving | 120ms; opacity, 4px down, no scale |
| Controls | 120ms in, 180ms out; chips and buttons lift 1px and grow their offset by 1px; press to 1px on `:active` at 80ms; underlines darken from `--ink-muted` to `--ink` |
| A page change | scroll to the top first, never animated; then the column fades and rises 8px over 240ms. The bar and the rail don't move |
| On this page's accent bar | 180ms transform between headings |
| The theme picker and Aa opening / closing | as a window: 180ms, rising 6px, opacity over the first 120ms / 120ms, 4px down |
| "Link copied" | 140ms crossfade; returns after 1.8s |
| Leads drawing on first view | 450ms, 30ms stagger |
| A theme change | 320ms colour crossfade |
| The bar sliding away | 280ms |
| The reading dot | follows in 320ms; blinks every 4.2s; falls asleep after 20s still |
| The name's tooltip | 140ms opacity, 180ms transform |
| Hover | 180ms |
| Hover resting on an instrument's square before its card previews it | **150ms** |

**Instruments: hover previews, a press pins** (Aahil, 30 Nov: "i cant hover on a card then click on
open it cause moving the mouse opens another card"). Where an instrument shows an item's detail in a
card beside it (the board today), a click or a tap **pins** the item: the card stays on it until
another is pressed, or Escape, and the pinned square keeps the selected ring. Hover only previews,
after the pointer rests 150ms on an item, never while one is pinned, and never for touch. While
nothing is pinned, a pointer leaving the shown item toward the card, inside the previews' safe
triangle, switches nothing on the way. The arrow keys move what is shown (a pin moves with them),
Enter or Space pins. One owner: `useHoverPin` (`components/lab/instruments/hover-pin.ts`).

**Reduced motion** (one owner, `lib/motion/reduced.ts`): every animation is opacity only and ≤ 120ms,
nothing travels, the dot stays still, and Lenis never starts. Motion's `MotionConfig` is fed from the
owner, never `reducedMotion="user"`, so the query is not read twice. Reduced motion silences no cue:
Mute does (Sound, "Hover and press", 1 Dec). The hover tick plays for a fine pointer only; the `peek`
cue plays only for a tap, click or focus-open.

### The reading progress

Progress is the body's own: `p = clamp((scrollY − bodyTop) / (bodyHeight − innerHeight), 0, 1)`,
where the body ends at `[data-body-end]`, before References (shortcut 1). Finishing the text fills
the trail exactly. The trail is `transform: scaleX(p)` on a full-width element, never a width, and
the dot rides its end. **The bar's bottom edge is drawn from the first frame** in every theme, the
frame's colour (`--border`) at the rule's width, so at `p = 0` the dot sits on a line rather than
floating under the bar's words (27 Nov). The dot (22px) is ink-outlined; in Lab Dark its outline is ink at 85%, 1.75px,
filled `--raised`. The footer hop happens only once `p = 1`. Chapter ticks are 14×6px,
`--ink` at 18% on light grounds and **34% on dark ones** (decision 13), the current one filled
`--accent`.

### The name (Aahil, 22–28 Nov)

Wherever a Lab page says his name (`Name`, API.md §6), the first word, **Aahil**, is
double-underlined (1px, `--ink-muted`, 4px offset; `currentColor` and 3px on hover, focus and open).
With JavaScript off it is only that word; once the script runs it is a button. Nothing on a Lab page
pronounces it.

- **The tooltip**: one line, **आहिल · اءحل**, and no button in it. No second "Aahil": the reader is
  pointing at it. Devanagari in Tiro Devanagari Hindi at 1.3125rem, Arabic script (Naskh, not
  Nastaliq) at 1.25rem, `lang="hi"` and `lang="ar" dir="rtl"`, a `--ink-muted` middle dot between.
  The spellings are final and are copy (`copy.nameDevanagari`, `copy.nameArabic`). `--raised`, the
  2px `--box-edge` frame, 12px radius, the box's hard offset; 48px tall.
- **Opening**: on hover (a mouse or pen), keyboard focus or a tap, 140ms opacity and 180ms transform,
  rising 4px. Above the name, or below it where the bar leaves no room; slid sideways to stay 8px
  inside the screen at 390px; never over the name. Closing: Escape, a press outside, focus leaving,
  or the pointer leaving, after a 220ms grace (`INTENT.close`) and across a bridge over the 10px gap.
- **Loading**: nothing on load. The first open fetches the two fonts.

**The easter egg** (Aahil, 28 Nov, evening: "on clicking the name like 10 times, unlock … then
subsequently clicking would play each of these new recordings in order … make it configurable …
and obvious that its an easter egg"). Only while the server holds the key (`LAB_EGG_KEY`) and a
sealed manifest; without them there is no egg at all, nothing hints at one, and its routes 404.
The count is `lib/lab/name-egg.ts`; the list, its captions and its effects are the manifest's
(`lib/lab/egg/manifest.ts`), which reaches a browser only after the tenth press.

- **Counting**: every press on the name (a click, a tap, Enter) counts, silently (Aahil, 29 Nov:
  "don't show anything till the 10th click"). Presses 1–9 are indistinguishable from presses with
  the egg off: the tooltip behaves as it does there (a tap or a key toggles it), with no row, no
  change of size, no sound, nothing announced and nothing in the DOM that counts. Four seconds
  without a press start the count again. The 10th opens the tooltip if that press would have closed
  it, and from then on every press keeps it open.
- **The find, on the 10th**: a row appears under the scripts as a chip, `--mark` under `--accent-ink`, framed, a 2px
  offset, a padlock whose shackle swings open once (520ms), and **Easter egg found**: "Aahil, in
  his own voice" (`copy.nameEggFound*`; "unlock" is a banned word, rule 2). It enters over 420ms,
  rising 4px with a slight overshoot; under reduced motion, opacity alone and the shackle at rest
  open. After 2.6s it settles to "Press the name again for the next one". The find is remembered
  (`lab.nameEgg`, local storage) and recorded with the canvas's trophies (`own-voice` in
  `canvas.eggs`), so the terminal's `eggs` lists it.
- **Then**: each press plays the next recording in the list's order (the 11th press plays the
  first); a press while one plays stops it and plays the next. Two guards (Aahil, 29 Nov: people
  clicked past ten and landed on the second recording): for **1.5s** after the find, and for the
  first **600ms** of a recording, a press is ignored, so it neither counts, plays nor moves the next
  recording on (`FOUND_QUIET_MS`, `CLIP_QUIET_MS`). The row shows **11 / 13**, the
  caption as a subtitle (wrapping, up to three lines; a long clip's follows along in parts at its
  segment times) and the canvas's three-bar meter, moving while it sounds and still under reduced
  motion. A loud clip's caption is set heavier and shakes by at most 1.5px with the level, never
  under reduced motion. A Mute the reader set turns a press into "Muted. Unmute in the Sound menu
  to hear it", and the next recording waits. A list without a blow plays straight through and wraps.
- **The blow** (Aahil, 28 Nov, night: "during those 2 seconds blow away everything on the site and
  just leave a small play button"). While the `blow` clip sounds, from `blowFrom` (his breath in,
  then 1.34 s in, the gust), every visible block flies off from the name's position: pushed away,
  tumbling (at most 420°/s), fading. The force is the clip's own envelope (measured into the
  manifest), so a nearer block lets go first and a stronger gust throws harder; during the inhale
  blocks lean up to 4px toward the name. Blocks are snapshotted once and moved by WAAPI transforms
  and opacity only, on the clip's clock: no reflow, no `backdrop-filter`. Large painted boxes fade
  in the blow's last third. When it ends the page is the ground (`--canvas-base`) and one **44px
  play button** where the name was: `--raised`, the 2px `--box-edge`, 12px radius, the box's hard
  offset, `--mark` under `--accent-ink` while the finale plays. Under reduced motion nothing flies:
  the page fades out with the breath.
- **The finale**: the button plays the `finale` clip, its caption under the button in the tooltip's
  frame with "13 / 13". When it ends, a full load of `/lab` from the top (the egg's history entry
  replaced), the count started again (`lab.nameEgg` cleared) and the `own-voice` trophy kept.
  **Escape**, or the browser's **Back**, at any point of the blow or the lone button puts the page
  back as it was, no reload, the egg still found.
- **Private** (Aahil: "ensure nothing else can reach these recordings, last time brave search picked
  up my meme photo"). The repo is public, so the clips and the manifest are AES-256-GCM ciphertext
  at rest, each clip named by its ciphertext's hash. The manifest answers only a same-origin POST;
  a clip only an `<audio>` request; anything else 404s; every egg response is `noindex, nofollow,
  noarchive, nosnippet`, private, inline. `/api/lab/egg` is in robots.txt's Disallow. `check:lab`
  rule EG proves no hash, caption or audio reaches `public/`, a chunk or a prerendered page.
- **Adding and removing**: `npm run egg` (list, add, remove, move, caption, flags), held by
  `validateEggManifest`: at most one `blow`, the `finale` right after it.
  `.claude/skills/update-content/SKILL.md` says how.

### Demo content

Until Aahil writes the real Lab, it can show a **demo set**: `content/data/lab.json` → `"demo": true`
(Aahil, 27 Nov: "have a demo mode with pre populated content so that i can understand look and feel
on prod, we'll delete everything in the end"). While it is on, every Lab page shows a small, quiet
**"Demo content"** marker in the bar, at `--lab-fs-meta` and `--ink-muted`, with no fill and no
accent, so it reads as a label rather than a warning. Its words are `copy.demoMarker`. The rules are
in API.md, "Demo mode".

### Open questions, answered (27 Nov)

- The essays keep names as published. No value.
- ~~The rail appears after the first scroll~~: overturned the same day, once Aahil saw it. The rail
  is there from the first screen (above, Layout).
- The Lab goes live without Tracks. No value until Aahil approves a list.

## Non-negotiables

1. Pan and zoom **never** pass through React state. Transform lives in a ref, written to
   `world.style.transform` in a rAF loop.
2. `--accent` ≤ ~5% of pixels.
3. No `backdrop-filter` inside the transformed world.
4. Every dock item is a real `<button>`. Every window is real, server-rendered DOM.
5. **`/` renders completely with JavaScript disabled.** The guarantee moved here when `/resume`
   was removed — the front page is the plain, readable surface now, and it 308s from the old URL.
   What keeps this true: `.reveal` is visible in CSS and hidden at runtime, and the Experience
   collapse is gated on `@media (scripting: enabled)`, so nothing is ever hidden behind a control
   that cannot work.
