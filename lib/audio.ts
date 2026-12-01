'use client'

/**
 * Synthesised UI sound. Zero audio files — a handful of oscillators cost nothing to ship and
 * can't 404.
 *
 * The goal is "alive, not annoying": every cue is short, low-gain and slightly randomised, and
 * everything runs through one shared chain so nothing can ever be shrill or loud.
 *
 *   voices  →  master gain  →  low-pass  →  out
 *                          ↘  short delay (feedback)  ↗
 *
 * The delay is what stops it sounding like a beep test — a little air makes repeated clicks
 * feel like they belong in a room. Muted on arrival; browsers block audio before a gesture
 * anyway, so "on by default" would be a fiction.
 */

type Cue =
  | 'open'
  | 'close'
  | 'hover'
  | 'click'
  | 'minimise'
  | 'arrange'
  | 'theme'
  // arcade
  | 'tick'
  | 'score'
  | 'fail'
  | 'unlock'
  // the Lab: the hover tick (1 Dec), previews, page turns, instruments
  | 'point'
  | 'peek'
  | 'turn'
  | 'counter'
  | 'deal'

/** The cues the Lab may play, by the names its cross-lane events carry (API.md §7). */
export const LAB_CUES = ['peek', 'turn', 'counter', 'deal'] as const
export type LabCue = (typeof LAB_CUES)[number]
/** The cues voiced for the Lab, through its make-up bus: the four above and the hover tick. */
const LAB_VOICED: ReadonlySet<Cue> = new Set<Cue>([...LAB_CUES, 'point'])

const KEY = 'canvas.sound'
const KEY_UI_VOL = 'canvas.uiVolume'
const KEY_MASTER = 'canvas.masterVolume'
let enabled = false
let loaded = false
const listeners = new Set<() => void>()

let ctx: AudioContext | null = null
let bus: GainNode | null = null
/** The Lab's cues: `LAB_MAKEUP`, into `bus`. */
let labBus: GainNode | null = null
/** Where the cue being played sends its voices: `bus`, or `labBus` for a Lab cue. */
let out: GainNode | null = null
let uiVolume = 0.7
let masterVolume = 0.8

/**
 * Make-up gain for the interface bus, because the two halves of the mixer were never level
 * matched against each other.
 *
 * The music is an `<audio>` element playing a mastered track at `0.5 * master`, so around 0.4 of
 * full scale, continuous and full band. A cue is a synthesised transient peaking near 0.08,
 * rolled off at 1.8kHz, lasting a tenth of a second. Set the two sliders to the same place and
 * the numbers say they match while your ears put roughly 25dB between them — so the interface
 * was inaudible under its own soundtrack at every setting anyone would actually choose.
 *
 * This closes about 8dB of that. Not all of it: a click is meant to sit under the music, just
 * not beneath the floor. Tune here rather than in the cue table — the per-cue gains encode the
 * balance BETWEEN cues, which is already right and should not be disturbed to fix the mix.
 */
const UI_MAKEUP = 2.5

/**
 * Make-up gain for the Lab's cues (`LAB_CUES` and the hover tick, `point`), on a bus of their own between their voices and
 * the interface bus, so the desk's cues and the cue table stay as they are.
 *
 * The Lab's cues were voiced to sit under the desk's (none above 0.04), and they did, by about 9dB:
 * at the default levels they reached the speakers at 0.04 (−28 dBFS) where the desk's `open`
 * reaches 0.11 (−19 dBFS), short notes between 220 and 800Hz, so under any station they were not
 * there at all (Aahil, 30 Nov: "interface sounds arent working"). Every part of the path worked;
 * they were too quiet to hear. 2.25 (+7dB) brings the loudest of them, `counter`, level with the
 * desk's `open`, and the rest just under it. Tune here, not in the cue table, for the same reason
 * as `UI_MAKEUP`.
 */
const LAB_MAKEUP = 2.25
let volLoaded = false
/* Cached object so useSyncExternalStore sees a stable reference until a level actually moves. */
let volumes = { ui: uiVolume, master: masterVolume }
/** Shared LFO output, patched into every oscillator's detune for tape warble. */
let wobble: GainNode | null = null

/**
 * The one AudioContext for the whole site, created on the first sound someone asks for and never
 * before (check:lab rule 20). The interface cues below and the Lab's noise (`lib/ambience.ts`) share
 * it, each on its own bus, so a page never holds two.
 */
export function audioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Build the shared chain once. */
function audio(): { ctx: AudioContext; bus: GainNode } {
  if (ctx && bus) return { ctx, bus }
  ctx = audioContext()

  const master = ctx.createGain()
  master.gain.value = uiVolume * masterVolume * UI_MAKEUP

  /*
   * Lofi is mostly subtraction. Rolling the top off at ~1.8kHz is what turns a clean synth
   * beep into something that sounds like it came off tape — the brightness is the tell.
   */
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 1850
  tone.Q.value = 0.6

  // gentle saturation: rounds transients instead of letting them click
  const warm = ctx.createWaveShaper()
  const curve = new Float32Array(1024)
  for (let i = 0; i < 1024; i++) {
    const x = (i / 1023) * 2 - 1
    curve[i] = Math.tanh(x * 1.6)
  }
  warm.curve = curve
  warm.oversample = '2x'

  // a longer, dubbier delay than a UI normally wants — the space is half the character
  const delay = ctx.createDelay(1)
  delay.delayTime.value = 0.19
  const feedback = ctx.createGain()
  feedback.gain.value = 0.3
  const damp = ctx.createBiquadFilter()
  damp.type = 'lowpass'
  damp.frequency.value = 1100 // each repeat is duller than the last, like a tape echo
  const wet = ctx.createGain()
  wet.gain.value = 0.22

  master.connect(tone).connect(warm).connect(ctx.destination)
  master.connect(delay)
  delay.connect(damp).connect(feedback).connect(delay)
  delay.connect(wet).connect(tone)

  /*
   * Tape wobble. A slow LFO on every voice's detune, a few cents wide — pitch that is very
   * slightly unstable is the single most recognisable lofi cue.
   */
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 0.55
  const depth = ctx.createGain()
  depth.gain.value = 7
  lfo.connect(depth)
  lfo.start()
  wobble = depth

  const lab = ctx.createGain()
  lab.gain.value = LAB_MAKEUP
  lab.connect(master)
  labBus = lab

  bus = master
  return { ctx, bus }
}

interface Voice {
  /** Start frequency, Hz. */
  f: number
  /** End frequency; glides there across the note. Defaults to `f`. */
  to?: number
  dur: number
  gain: number
  type?: OscillatorType
  /** Seconds to wait before this voice starts, for arpeggios. */
  at?: number
  /** Cents of detune — two slightly detuned voices sound thicker than one. */
  detune?: number
}

function voice(v: Voice): void {
  const { ctx: c, bus } = audio()
  const t = c.currentTime + (v.at ?? 0)
  const osc = c.createOscillator()
  const g = c.createGain()

  osc.type = v.type ?? 'sine'
  osc.detune.value = v.detune ?? 0
  osc.frequency.setValueAtTime(v.f, t)
  if (v.to && v.to !== v.f) osc.frequency.exponentialRampToValueAtTime(v.to, t + v.dur)

  // slow, soft attack and a long tail — nothing in lofi has a hard edge
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(v.gain, t + 0.035)
  g.gain.exponentialRampToValueAtTime(0.0001, t + v.dur)

  if (wobble) wobble.connect(osc.detune)
  osc.connect(g).connect(out ?? bus)
  osc.start(t)
  osc.stop(t + v.dur + 0.03)
}

/** Filtered noise burst — gives ticks and swooshes a texture oscillators can't. */
function noise(dur: number, gain: number, from: number, to: number, at = 0): void {
  const { ctx: c, bus } = audio()
  const t = c.currentTime + at
  const frames = Math.ceil(c.sampleRate * dur)
  const buf = c.createBuffer(1, frames, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1

  const src = c.createBufferSource()
  src.buffer = buf
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 1.1
  bp.frequency.setValueAtTime(from, t)
  bp.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)

  src.connect(bp).connect(g).connect(out ?? bus)
  src.start(t)
  src.stop(t + dur)
}

/** ±cents of wobble, so repeated hovers never sound mechanically identical. */
const vary = (hz: number, cents = 22) => hz * Math.pow(2, ((Math.random() * 2 - 1) * cents) / 1200)

/*
 * A C-major pentatonic scale. No semitones means no combination of these can clash, so cues
 * that overlap — a hover during an open, say — still sound intentional.
 */
const P = { c3: 130.8, g3: 196.0, a3: 220.0, c4: 261.6, d4: 293.7, e4: 329.6, g4: 392.0, a4: 440.0, c5: 523.3 }

const CUES: Record<Cue, () => void> = {
  // a soft two-note rise, low and rounded
  open: () => {
    voice({ f: vary(P.c4), dur: 0.5, gain: 0.05, type: 'triangle' })
    voice({ f: vary(P.g4), dur: 0.55, gain: 0.03, type: 'sine', at: 0.07 })
    noise(0.05, 0.008, 1200, 500)
  },
  close: () => {
    voice({ f: vary(P.g4), dur: 0.4, gain: 0.04, type: 'triangle' })
    voice({ f: vary(P.c4), dur: 0.5, gain: 0.028, type: 'sine', at: 0.06 })
  },
  // fires on every dock pass, so it stays under the conversation: one dull tap
  hover: () => voice({ f: vary(P.a4, 55), dur: 0.09, gain: 0.012, type: 'sine' }),
  // a felt mallet — soft transient, quick decay
  click: () => {
    voice({ f: vary(P.e4), dur: 0.3, gain: 0.045, type: 'triangle' })
    voice({ f: vary(P.e4 * 2), dur: 0.12, gain: 0.012, type: 'sine' })
    noise(0.04, 0.014, 900, 380)
  },
  // everything settling back down
  minimise: () => {
    voice({ f: P.a4, to: P.c3, dur: 0.55, gain: 0.04, type: 'sine' })
    noise(0.3, 0.012, 1400, 320)
  },
  // a brushed sweep with a pentatonic run over it
  arrange: () => {
    noise(0.4, 0.016, 500, 1600)
    ;[P.c4, P.e4, P.g4, P.c5].forEach((f, i) =>
      voice({ f, dur: 0.45, gain: 0.024, type: 'sine', at: 0.06 + i * 0.07 }),
    )
  },
  // an add9 chord, arpeggiated slowly — the one cue allowed to linger
  theme: () => {
    ;[P.c4, P.e4, P.g4, P.d4 * 2, P.a4].forEach((f, i) =>
      voice({ f, dur: 1.1, gain: 0.022, type: 'sine', at: i * 0.08, detune: i * 4 }),
    )
  },
  /*
   * Game cues. These fire far more often than the window ones — a `tick` can land every few
   * hundred milliseconds while Snake is running — so they are quieter and shorter than
   * everything above, and still drawn from the same pentatonic table so they can never clash
   * with a card opening underneath them.
   */
  // eating, merging, revealing: a small bright blip
  tick: () => voice({ f: vary(P.g4, 40), dur: 0.07, gain: 0.014, type: 'triangle' }),
  // a run up the scale — scoring, clearing a board
  score: () => {
    ;[P.e4, P.g4, P.c5].forEach((f, i) =>
      voice({ f, dur: 0.32, gain: 0.026, type: 'triangle', at: i * 0.055 }),
    )
  },
  // a short fall. Deliberately not harsh: losing at minesweeper is not an error state
  fail: () => {
    voice({ f: P.e4, to: P.g3, dur: 0.34, gain: 0.03, type: 'sine' })
    noise(0.12, 0.01, 800, 260)
  },
  // something hidden just gave way
  unlock: () => {
    noise(0.5, 0.012, 400, 2200)
    ;[P.c4, P.g4, P.c5, P.e4 * 2].forEach((f, i) =>
      voice({ f, dur: 0.9, gain: 0.026, type: 'sine', at: i * 0.09, detune: i * 3 }),
    )
  },
  /*
   * The Lab's cues. A reading surface is quieter than the desk, so these sit under the window cues:
   * none peaks above 0.04 before the make-up gain, well inside the 0.08 ceiling (DIRECTION, "Sound").
   * Same pentatonic table, same chain, so a page turn under a station never clashes with it. A
   * click in the Lab is the desk's own `click`, through the desk's bus.
   */
  // the pointer arriving on a link or a control (Aahil, 1 Dec): the desk's hover tap, on the Lab's
  // bus, a touch fuller so it is heard over a station at all; still the softest thing in the Lab
  point: () => voice({ f: vary(P.a4, 55), dur: 0.09, gain: 0.014, type: 'sine' }),
  // a preview opening on a tap, a click or focus: the softest touch, one high note
  peek: () => voice({ f: vary(P.g4 * 2, 30), dur: 0.12, gain: 0.016, type: 'sine' }),
  // a page turning: a short brushed sweep and a low note under it
  turn: () => {
    noise(0.16, 0.018, 700, 1700)
    voice({ f: vary(P.c4), dur: 0.22, gain: 0.018, type: 'sine', at: 0.04 })
  },
  // a counter ticking over in an instrument: two notes a fifth apart, the second quieter
  counter: () => {
    voice({ f: vary(P.e4, 12), dur: 0.14, gain: 0.022, type: 'triangle' })
    voice({ f: vary(P.e4 * 1.5, 12), dur: 0.1, gain: 0.01, type: 'sine', at: 0.035 })
  },
  // a card dealt onto a board: a flick of paper, then the card settling
  deal: () => {
    noise(0.07, 0.022, 2200, 900)
    voice({ f: vary(P.a3, 20), dur: 0.18, gain: 0.02, type: 'triangle', at: 0.02 })
  },
}

/** Interface-cue level, 0–1. Multiplied by master before it reaches the bus. */


function loadVolumes(): void {
  if (volLoaded) return
  volLoaded = true
  try {
    /*
     * Read the raw string first. `Number(null)` is 0, so parsing an ABSENT key and then checking
     * `>= 0` accepts it — which silently set every first-time visitor's volume to zero: sound
     * switched on, nothing audible.
     */
    const rawU = localStorage.getItem(KEY_UI_VOL)
    const rawM = localStorage.getItem(KEY_MASTER)
    if (rawU !== null && Number.isFinite(Number(rawU))) uiVolume = clamp01(Number(rawU))
    if (rawM !== null && Number.isFinite(Number(rawM))) masterVolume = clamp01(Number(rawM))
  } catch {
    /* private mode */
  }
  volumes = { ui: uiVolume, master: masterVolume }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Levels as one snapshot, for useSyncExternalStore. */
export function getVolumes(): { ui: number; master: number } {
  loadVolumes()
  return volumes
}

const SERVER_VOLUMES = { ui: 0.7, master: 0.8 }
export const getVolumesServerSnapshot = () => SERVER_VOLUMES

function applyGain(): void {
  if (bus) bus.gain.value = uiVolume * masterVolume * UI_MAKEUP
}

export function setUiVolume(v: number): void {
  uiVolume = clamp01(v)
  volLoaded = true
  volumes = { ui: uiVolume, master: masterVolume }
  applyGain()
  try {
    localStorage.setItem(KEY_UI_VOL, String(uiVolume))
  } catch {}
  for (const l of listeners) l()
}

/** Master scales BOTH buses — interface cues here, and the ambience element via a callback. */
let onMasterChange: ((m: number) => void) | null = null
export function onMaster(fn: (m: number) => void): void {
  onMasterChange = fn
  /*
   * Apply immediately on registration. The two buses have different defaults (audio 0.8,
   * ambience 1) and were only ever reconciled when setMasterVolume fired — so on a fresh visit
   * the Master fader read 80% while the music actually played at 100%, and dragging it looked
   * like the first thing that made it work.
   */
  loadVolumes()
  fn(masterVolume)
}

export function setMasterVolume(v: number): void {
  masterVolume = clamp01(v)
  volLoaded = true
  volumes = { ui: uiVolume, master: masterVolume }
  applyGain()
  onMasterChange?.(masterVolume)
  try {
    localStorage.setItem(KEY_MASTER, String(masterVolume))
  } catch {}
  for (const l of listeners) l()
}

export function play(cue: Cue): void {
  // the stored preference, read here too: a cue can be asked for before any menu has read it
  if (!getSoundSnapshot() || muted) return
  loadVolumes()
  const { ctx: c, bus } = audio()
  if (c.state === 'suspended') void c.resume()
  out = LAB_VOICED.has(cue) ? labBus : bus
  try {
    CUES[cue]()
  } finally {
    out = null
  }
}

export function isSoundOn(): boolean {
  return enabled
}

/*
 * Exposed as an external store rather than `useState` + an effect. Reading localStorage during
 * render would be a hydration mismatch (the server has no localStorage), and setting state
 * inside an effect causes a cascading render.
 */
export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSoundSnapshot(): boolean {
  if (!loaded) {
    loaded = true
    try {
      enabled = localStorage.getItem(KEY) === 'on'
    } catch {
      enabled = false
    }
  }
  return enabled
}

/** Always muted in the server-rendered HTML — there is no preference to read yet. */
export function getSoundServerSnapshot(): boolean {
  return false
}

export function setSoundOn(on: boolean): void {
  enabled = on
  loaded = true
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    /* private mode — the preference just won't persist */
  }
  for (const l of listeners) l()
}

/*
 * Mute, and the one sound that ignores "muted on arrival".
 *
 * Two states that are easy to blur, so they are kept apart here and nowhere else:
 *
 *   - **Interface sounds off** is how every visitor arrives (`enabled` above). It is a default, not
 *     a choice anyone made, and it silences only the interface cues.
 *   - **Muted** is a choice: the Mute button in the Lab's Sound menu. It silences everything that
 *     comes out of this site — the cues, the radio, the noise and the name.
 *
 * His recordings (the easter egg on his name) are the exception to the first and never to the
 * second (Aahil's decision, 28 Nov): a reader pressing the name asked to hear it, so the arrival
 * default does not block it, while a reader who pressed Mute is never spoken to. Components ask `clipAllowed()`; none of them
 * reads either flag itself.
 *
 * Mute lives in memory for the visit. The Lab's pages are soft navigations, so it holds across
 * them; a full reload starts unmuted, as every visit does (no storage key holds it: API.md §10).
 */
let muted = false
/* One object per state, so useSyncExternalStore sees a stable snapshot. */
let mixState = { enabled: false, muted: false }

export function isMuted(): boolean {
  return muted
}

export function setMuted(m: boolean): void {
  muted = m
  if (muted) stopClip()
  for (const l of listeners) l()
}

/** Interface sounds and Mute as one snapshot, for the Lab's Sound menu. */
export function getMixSnapshot(): { enabled: boolean; muted: boolean } {
  const on = getSoundSnapshot()
  if (mixState.enabled !== on || mixState.muted !== muted) mixState = { enabled: on, muted }
  return mixState
}
const SERVER_MIX = { enabled: false, muted: false }
export const getMixServerSnapshot = () => SERVER_MIX

/** May a clip the reader asked for play now? Only Mute says no. */
export function clipAllowed(): boolean {
  return !muted
}

/*
 * Clips: his own recordings, the easter egg on his name in the Lab (sealed in `content/lab/egg/`,
 * served by `/api/lab/egg/<hash>`), and the site's one exception to "zero audio files".
 *
 * One `<audio>` element plays every clip, made on the first play and never before, with
 * `preload="none"`, so nothing is fetched until the press that plays it. A press while one clip
 * plays hands over: the old caller hears `onDone`, the element switches source, the new one plays.
 * An element rather than a decoded buffer: it needs no AudioContext, so hearing his voice never
 * starts the Web Audio graph.
 */
/*
 * A voice recorded on a phone lands near full scale; at the Master level alone it would sit over
 * the cues and the radio (≈ 0.4). Most of Master keeps it the loudest thing for a second without
 * being startling. Tune here, not per clip.
 */
const CLIP_LEVEL = 0.6
type ClipOn = { onPlaying?: () => void; onDone?: () => void; gain?: number }
type ClipRun = { on: ClipOn; started: boolean }
let clipEl: HTMLAudioElement | null = null
let run: ClipRun | null = null

function clipElement(): HTMLAudioElement {
  if (clipEl) return clipEl
  const el = new Audio()
  el.preload = 'none'
  el.hidden = true
  el.setAttribute('aria-hidden', 'true')
  el.dataset.clip = ''
  const finish = (e: Event) => {
    const r = run
    // a pause or end left over from the clip before this one arrives before this one's `playing`
    if (!r || (!r.started && e.type !== 'error')) return
    run = null
    r.on.onDone?.()
  }
  el.addEventListener('playing', () => {
    if (!run) return
    run.started = true
    run.on.onPlaying?.()
  })
  el.addEventListener('ended', finish)
  el.addEventListener('pause', finish)
  el.addEventListener('error', finish)
  document.body.appendChild(el)
  clipEl = el
  return el
}

/** How far into the clip that is playing, in seconds, or null when none is. Captions follow it. */
export function clipTime(): number | null {
  return run?.started && clipEl && !clipEl.paused ? clipEl.currentTime : null
}

/** Stops whatever clip is playing. */
export function stopClip(): void {
  clipEl?.pause()
}

/**
 * Plays a clip from its start, unless the reader muted. `onPlaying` fires when sound actually
 * starts; `onDone` when it ends, is stopped (Mute, or another clip taking over) or fails, so a
 * caller ties its "playing" look to exactly that span. Returns false when nothing will play.
 * `gain` (dB, ≥ 0) is a clip's make-up gain from its manifest, applied to the element's volume,
 * which never passes 1, so the output never peaks over the file's own true peak.
 */
export function playClip(src: string, on: ClipOn = {}): boolean {
  if (!clipAllowed()) return false
  loadVolumes()
  const a = clipElement()
  const prev = run
  const me: ClipRun = { on, started: false }
  run = me
  prev?.on.onDone?.()
  a.volume = Math.min(1, masterVolume * CLIP_LEVEL * 10 ** (Math.max(0, on.gain ?? 0) / 20))
  const url = new URL(src, location.href).href
  if (a.src === url && !a.paused) {
    // the same clip again, mid-play: back to the top without a pause between
    a.currentTime = 0
    me.started = true
    on.onPlaying?.()
    return true
  }
  if (a.src !== url) a.src = url
  else a.currentTime = 0
  a.play().catch(() => {
    if (run !== me) return
    run = null
    on.onDone?.()
  })
  return true
}
