// Sound, synthesized on the fly with the Web Audio API: chiptune music and effects, no audio
// files. The music follows the game's state; the scene and story play effects as things happen.
// Music and effects can each be turned off from the menu, and the choice is remembered.
import { useSyncExternalStore } from 'react'
import { quest, type QuestState } from './store.ts'

export interface SoundSettings {
  readonly music: boolean
  readonly effects: boolean
}

export interface SoundState extends SoundSettings {
  /** The browser is holding audio back until the player presses a key or taps. */
  readonly blocked: boolean
}

export type Effect =
  | 'swing'
  | 'swingSteel'
  | 'spin'
  | 'slimeHit'
  | 'slimePop'
  | 'bite'
  | 'faint'
  | 'splash'
  | 'paddle'
  | 'shake'
  | 'chomp'
  | 'drink'
  | 'itemGet'
  | 'laugh'
  | 'victory'
  | 'clang'
  | 'dialogOpen'
  | 'gateOpen'
  | 'gateClose'
  | 'denied'
  | 'dialogNext'
  | 'smash'
  | 'thud'
  | 'doorOpen'
  | 'doorClose'
  | 'munch'
  | 'bell'
  | 'hoot'
  | 'flutter'
  | 'sleep'
  | 'wake'

const STORAGE_KEY = 'pomerium-quest/sound/v1'

/** Loudness of each bus; effects sit above the music so a hit is never lost under it. */
const LEVEL = { music: 0.18, effects: 0.5 }

/** How far ahead the music scheduler queues notes, and how often it wakes to queue more. */
const LOOKAHEAD_S = 0.15
const TICK_MS = 25

function loadSettings(): SoundSettings {
  const fallback = { music: true, effects: true }

  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)

    // SAFETY: written only by saveSettings below; a missing field falls back to on.
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<SoundSettings>) } : fallback
  } catch {
    return fallback
  }
}

function saveSettings(value: SoundSettings) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Storage can be unavailable (private windows); the choice then lasts for this tab only.
  }
}

interface Mixer {
  readonly ctx: AudioContext
  readonly music: GainNode
  readonly effects: GainNode
  readonly noise: AudioBuffer
}

interface Playing {
  readonly track: Track
  readonly out: GainNode
  readonly timer: ReturnType<typeof setInterval>
}

let settings = loadSettings()
let mixer: Mixer | undefined
let state: SoundState = { ...settings, blocked: true }
let playing: Playing | undefined
const listeners = new Set<() => void>()

// ── Instruments ─────────────────────────────────────────────────────────────────────────────

interface Voice {
  readonly wave: OscillatorType
  readonly freq: number
  /** Glides to this pitch over the note. */
  readonly to?: number
  readonly dur: number
  readonly peak: number
  /** Holds the note at full level and releases at the end, instead of decaying from the start. */
  readonly hold?: boolean
}

/** One oscillator note starting at `at`, with a click-free envelope. */
function tone(out: AudioNode, at: number, voice: Voice) {
  const ctx = out.context
  const osc = ctx.createOscillator()
  const env = ctx.createGain()
  const end = at + voice.dur

  osc.type = voice.wave
  osc.frequency.setValueAtTime(voice.freq, at)

  if (voice.to) osc.frequency.exponentialRampToValueAtTime(voice.to, end)
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(voice.peak, at + 0.006)

  if (voice.hold) {
    env.gain.setValueAtTime(voice.peak, Math.max(at + 0.006, end - 0.04))
    env.gain.linearRampToValueAtTime(0, end)
  } else {
    env.gain.exponentialRampToValueAtTime(0.0001, end)
  }

  osc.connect(env).connect(out)
  osc.start(at)
  osc.stop(end + 0.02)
}

interface Burst {
  readonly filter: BiquadFilterType
  readonly freq: number
  /** Sweeps the filter to this frequency over the burst. */
  readonly to?: number
  readonly q?: number
  /** Swells in over this many seconds instead of starting at full level. */
  readonly attack?: number
  readonly dur: number
  readonly peak: number
}

/** A burst of filtered white noise: whooshes, splashes, hats and crunches. */
function hiss(mix: Mixer, out: AudioNode, at: number, burst: Burst) {
  const ctx = mix.ctx
  const source = ctx.createBufferSource()
  const filter = ctx.createBiquadFilter()
  const env = ctx.createGain()
  const end = at + burst.dur

  source.buffer = mix.noise
  filter.type = burst.filter
  filter.Q.value = burst.q ?? 1
  filter.frequency.setValueAtTime(burst.freq, at)

  if (burst.to) filter.frequency.exponentialRampToValueAtTime(burst.to, end)
  env.gain.setValueAtTime(burst.attack ? 0 : burst.peak, at)

  if (burst.attack) env.gain.linearRampToValueAtTime(burst.peak, at + burst.attack)
  env.gain.exponentialRampToValueAtTime(0.0001, end)
  source.connect(filter).connect(env).connect(out)
  source.start(at, Math.random() * 0.5)
  source.stop(end + 0.02)
}

const SEMITONE = new Map([
  ['C', 0],
  ['D', 2],
  ['E', 4],
  ['F', 5],
  ['G', 7],
  ['A', 9],
  ['B', 11],
])

const ACCIDENTAL = new Map([
  ['#', 1],
  ['b', -1],
])

/** 'C5', 'F#4' or 'Bb3' in Hz (A4 = 440). */
function hz(name: string) {
  const match = /^([A-G])([#b]?)(\d)$/.exec(name)

  if (!match) throw new Error(`not a note: ${name}`)
  const [, letter = 'C', accidental, octave] = match
  const pitch = (SEMITONE.get(letter) ?? 0) + (ACCIDENTAL.get(accidental ?? '') ?? 0)
  const midi = (Number(octave) + 1) * 12 + pitch

  return 440 * 2 ** ((midi - 69) / 12)
}

// ── Effects ─────────────────────────────────────────────────────────────────────────────────

/** Tiny bubbles popping over `spread` seconds: short sine chirps that rise, the sound of churned water. */
function bubbles(out: AudioNode, at: number, count: number, spread: number) {
  for (let i = 0; i < count; i++) {
    const freq = 500 + Math.random() * 1100

    tone(out, at + Math.random() * spread, {
      wave: 'sine',
      freq,
      to: freq * 1.6,
      dur: 0.02 + Math.random() * 0.03,
      peak: 0.06 + Math.random() * 0.06,
    })
  }
}

/** A pleasant rising chime after eating or drinking: health coming back. */
function healChime(out: AudioNode, at: number) {
  for (const [i, name] of ['C6', 'E6', 'G6'].entries())
    tone(out, at + i * 0.07, { wave: 'triangle', freq: hz(name), dur: 0.2, peak: 0.16 })
}

/** A vowel as three formants: the resonances that make a buzz sound like a voice, with their levels. */
type Vowel = readonly (readonly [freq: number, gain: number])[]

const OO: Vowel = [
  [350, 1],
  [800, 0.4],
  [2300, 0.1],
]

const AH: Vowel = [
  [750, 1],
  [1200, 0.6],
  [2550, 0.25],
]

interface Syllable {
  readonly pitch: number
  readonly dur: number
  /** The vowel it opens from, for a "mwa"; otherwise it's an "ah" throughout. */
  readonly from?: Vowel
  /** How far the pitch has sunk by the end. */
  readonly fall: number
  /** Slow vibrato, for a drawn-out note. */
  readonly vibrato?: boolean
}

/** Turns the music down for `seconds`, so a moment like the phish's laugh is heard clearly. */
function duck(mix: Mixer, seconds: number) {
  const gain = mix.music.gain
  const now = mix.ctx.currentTime

  gain.cancelScheduledValues(now)
  gain.setTargetAtTime(0, now, 0.08)
  setTimeout(
    () => gain.setTargetAtTime(settings.music ? LEVEL.music : 0, mix.ctx.currentTime, 0.4),
    seconds * 1000,
  )
}

/**
 * A diabolical "mwa-ha-ha-ha… haaaa": a voice made from a buzz shaped by vowel formants. Each "ha"
 * lifts then falls and sits lower than the last, and the last one is drawn out and sinks, over a
 * swelling tritone and a dark echo. The music ducks out of the way while it plays.
 */
function laugh(mix: Mixer, out: AudioNode, at: number) {
  const ctx = mix.ctx
  // Keeps the rumble out: small speakers break up trying to play it.
  const voice = ctx.createBiquadFilter()
  const echo = ctx.createDelay()
  const feedback = ctx.createGain()
  const darken = ctx.createBiquadFilter()
  const send = ctx.createGain()

  voice.type = 'highpass'
  voice.frequency.value = 250
  voice.connect(out)
  // The echo lands off the laugh's beat, so it trails the voice instead of smearing it.
  echo.delayTime.value = 0.31
  feedback.gain.value = 0.3
  darken.type = 'lowpass'
  darken.frequency.value = 1600
  send.gain.value = 0.35
  voice.connect(send).connect(echo).connect(darken).connect(out)
  darken.connect(feedback).connect(echo)
  duck(mix, 4)

  const syllable = (start: number, said: Syllable) => {
    const end = start + said.dur
    const osc = ctx.createOscillator()
    const soften = ctx.createBiquadFilter()
    const env = ctx.createGain()
    const body = ctx.createBiquadFilter()
    const bodyLevel = ctx.createGain()

    osc.type = 'sawtooth'
    // A laugh's "ha" scoops up and then falls away.
    osc.frequency.setValueAtTime(said.pitch * 0.95, start)
    osc.frequency.linearRampToValueAtTime(said.pitch * 1.08, start + said.dur * 0.3)
    osc.frequency.exponentialRampToValueAtTime(said.pitch * said.fall, end)

    if (said.vibrato) {
      const lfo = ctx.createOscillator()
      const depth = ctx.createGain()

      lfo.frequency.value = 5
      depth.gain.value = said.pitch * 0.015
      lfo.connect(depth).connect(osc.frequency)
      lfo.start(start)
      lfo.stop(end + 0.02)
    }

    soften.type = 'lowpass'
    soften.frequency.value = 3500
    osc.connect(soften)

    for (const [i, [freq, level]] of AH.entries()) {
      const formant = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      const opening = said.from?.[i]

      formant.type = 'bandpass'
      formant.Q.value = 6
      formant.frequency.setValueAtTime(opening?.[0] ?? freq, start)
      formant.frequency.linearRampToValueAtTime(freq, start + Math.min(0.18, said.dur / 2))
      gain.gain.value = level * 1.1
      soften.connect(formant).connect(gain).connect(env)
    }

    // A little of the plain buzz, so the voice has a chest and isn't all whistle.
    body.type = 'lowpass'
    body.frequency.value = 600
    bodyLevel.gain.value = 0.1
    soften.connect(body).connect(bodyLevel).connect(env)

    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(1, start + 0.015)
    env.gain.linearRampToValueAtTime(0.7, Math.max(start + 0.02, end - 0.06))
    env.gain.linearRampToValueAtTime(0, end)
    env.connect(voice)
    osc.start(start)
    osc.stop(end + 0.02)
  }

  // The breath of an "h" before a syllable.
  const breath = (start: number) =>
    hiss(mix, voice, start - 0.045, {
      filter: 'bandpass',
      freq: 1800,
      q: 1.2,
      attack: 0.02,
      dur: 0.06,
      peak: 0.12,
    })

  syllable(at, { pitch: 135, dur: 0.45, from: OO, fall: 0.85 })

  const has = 7
  const first = at + 0.6

  for (let i = 0; i < has; i++) {
    const start = first + i * 0.22

    breath(start)
    syllable(start, { pitch: 190 - i * 9, dur: 0.17, fall: 0.85 })
  }

  const last = first + has * 0.22 + 0.1

  breath(last)
  syllable(last, { pitch: 150, dur: 1.0, fall: 0.6, vibrato: true })

  // A soft, swelling tritone underneath: the devil's interval.
  for (const name of ['D3', 'Ab3']) {
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const end = last + 1.4

    osc.type = 'triangle'
    osc.frequency.value = hz(name)
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(0.05, at + 1.2)
    env.gain.setValueAtTime(0.05, end - 1)
    env.gain.linearRampToValueAtTime(0, end)
    osc.connect(env).connect(out)
    osc.start(at)
    osc.stop(end + 0.02)
  }

  setTimeout(() => voice.disconnect(), 8000)
}

/** The bell's note (the G below middle C), and when each of its tolls starts, in seconds. */
const BELL_HZ = 196
const BELL_TOLLS = [0, 0.95, 1.9] as const

/** A church bell's partials: each one's pitch as a multiple of the note, how long it rings and how loud. */
const BELL_PARTIALS: readonly (readonly [ratio: number, dur: number, peak: number])[] = [
  [0.5, 2.8, 0.12],
  [1, 2.4, 0.2],
  [1.19, 1.8, 0.09],
  [1.5, 1.4, 0.05],
  [2, 1.3, 0.11],
  [3, 0.7, 0.04],
]

const EFFECTS: Record<Effect, (mix: Mixer, out: AudioNode, at: number) => void> = {
  swing: (mix, out, at) =>
    hiss(mix, out, at, { filter: 'bandpass', freq: 1800, to: 500, q: 1.6, dur: 0.14, peak: 0.55 }),
  swingSteel: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'bandpass', freq: 3600, to: 900, q: 1.6, dur: 0.15, peak: 0.55 })
    tone(out, at + 0.02, { wave: 'sine', freq: 2640, dur: 0.18, peak: 0.04 })
  },
  // A whoosh that rises as the blade comes round and falls away, with a thin ring of steel under it.
  spin: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'bandpass', freq: 700, to: 4200, q: 1.4, dur: 0.12, peak: 0.5 })
    hiss(mix, out, at + 0.1, { filter: 'bandpass', freq: 4200, to: 600, q: 1.4, dur: 0.14, peak: 0.45 })
    tone(out, at + 0.02, { wave: 'sine', freq: 1760, to: 2640, dur: 0.2, peak: 0.04 })
  },
  slimeHit: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 1400, dur: 0.06, peak: 0.7 })
    tone(out, at, { wave: 'sine', freq: 560, to: 140, dur: 0.15, peak: 0.4 })
    tone(out, at + 0.01, { wave: 'triangle', freq: 260, to: 90, dur: 0.13, peak: 0.3 })
  },
  slimePop: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 1400, dur: 0.06, peak: 0.7 })
    tone(out, at, { wave: 'sine', freq: 300, to: 1100, dur: 0.12, peak: 0.4 })
    tone(out, at + 0.1, { wave: 'square', freq: hz('E6'), dur: 0.08, peak: 0.06 })
    tone(out, at + 0.17, { wave: 'square', freq: hz('B6'), dur: 0.14, peak: 0.06 })
  },
  bite: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 900, to: 200, dur: 0.18, peak: 0.6 })
    tone(out, at, { wave: 'sine', freq: 190, to: 60, dur: 0.2, peak: 0.5 })
    tone(out, at + 0.03, { wave: 'square', freq: 700, to: 300, dur: 0.18, peak: 0.1 })
  },
  faint: (_mix, out, at) => {
    for (const [i, name] of ['G4', 'F#4', 'F4', 'E4'].entries())
      tone(out, at + i * 0.17, { wave: 'square', freq: hz(name), dur: 0.16, peak: 0.1, hold: true })
    tone(out, at + 0.7, { wave: 'triangle', freq: hz('C4'), to: hz('G3'), dur: 0.9, peak: 0.3 })
    tone(out, at + 0.7, { wave: 'square', freq: hz('Eb4'), to: hz('Bb3'), dur: 0.9, peak: 0.05 })
  },
  /** Jumping in: a thump, a spray that falls back, and the water churning with bubbles. */
  splash: (mix, out, at) => {
    tone(out, at, { wave: 'sine', freq: 140, to: 50, dur: 0.15, peak: 0.4 })
    hiss(mix, out, at, { filter: 'highpass', freq: 1800, dur: 0.3, peak: 0.35 })
    hiss(mix, out, at, { filter: 'lowpass', freq: 2200, to: 500, attack: 0.02, dur: 0.5, peak: 0.45 })
    bubbles(out, at + 0.04, 12, 0.4)
  },
  /** A paddling stroke: water sloshing past, with a few bubbles. */
  paddle: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 1300, to: 450, attack: 0.05, dur: 0.24, peak: 0.3 })
    hiss(mix, out, at + 0.03, { filter: 'bandpass', freq: 3000, q: 0.7, attack: 0.03, dur: 0.12, peak: 0.06 })
    bubbles(out, at + 0.02, 5, 0.18)
  },
  /** One swing of a wet dog's shake: a flap of fur and a few flung drops, never quite the same twice. */
  shake: (mix, out, at) => {
    const freq = 900 + Math.random() * 900

    hiss(mix, out, at, { filter: 'bandpass', freq, to: freq / 2.5, q: 0.9, dur: 0.05, peak: 0.3 })

    for (let i = 0; i < 2; i++)
      tone(out, at + 0.01 + Math.random() * 0.04, {
        wave: 'sine',
        freq: 1600 + Math.random() * 1400,
        dur: 0.03,
        peak: 0.03,
      })
  },
  chomp: (mix, out, at) => {
    for (const bite of [0, 0.16]) {
      hiss(mix, out, at + bite, { filter: 'lowpass', freq: 1600, dur: 0.07, peak: 0.55 })
      tone(out, at + bite, { wave: 'square', freq: 220, to: 110, dur: 0.07, peak: 0.08 })
    }

    tone(out, at + 0.34, { wave: 'sine', freq: 240, to: 520, dur: 0.11, peak: 0.35 })
    healChime(out, at + 0.52)
  },
  drink: (mix, out, at) => {
    for (const gulp of [0, 0.19, 0.38]) {
      tone(out, at + gulp, { wave: 'sine', freq: 280, to: 580, dur: 0.1, peak: 0.35 })
      hiss(mix, out, at + gulp, { filter: 'bandpass', freq: 700, q: 2, dur: 0.05, peak: 0.12 })
    }

    healChime(out, at + 0.56)
  },
  /**
   * A fanfare for finding something: a drum-roll pickup of three, then the melody climbs through
   * I, IV and V to land on a held chord with a cymbal and a sparkle. The music ducks out of the way.
   */
  itemGet: (mix, out, at) => {
    const melody: readonly (readonly [
      lead: string,
      harmony: string,
      bass: string,
      start: number,
      dur: number,
    ])[] = [
      ['A4', 'E4', 'A2', 0, 0.08],
      ['A4', 'E4', 'A2', 0.1, 0.08],
      ['A4', 'E4', 'A2', 0.2, 0.08],
      ['D5', 'A4', 'D3', 0.3, 0.28],
      ['G5', 'D5', 'G2', 0.62, 0.16],
      ['A5', 'E5', 'A2', 0.8, 0.16],
      ['D6', 'A5', 'D3', 0.98, 1.3],
    ]

    duck(mix, 2.6)

    for (const [lead, harmony, bass, start, dur] of melody) {
      tone(out, at + start, { wave: 'square', freq: hz(lead), dur, peak: 0.1, hold: true })
      tone(out, at + start, { wave: 'square', freq: hz(harmony), dur, peak: 0.05, hold: true })
      tone(out, at + start, { wave: 'triangle', freq: hz(bass), dur, peak: 0.3, hold: true })
    }

    for (const start of [0, 0.1, 0.2])
      hiss(mix, out, at + start, { filter: 'bandpass', freq: 2000, q: 0.8, dur: 0.06, peak: 0.2 })
    hiss(mix, out, at + 0.3, { filter: 'lowpass', freq: 1200, dur: 0.1, peak: 0.35 })
    tone(out, at + 0.98, { wave: 'square', freq: hz('F#5'), dur: 1.3, peak: 0.05, hold: true })
    hiss(mix, out, at + 0.98, { filter: 'highpass', freq: 5000, dur: 1.1, peak: 0.18 })

    for (const [i, name] of ['D6', 'F#6', 'A6', 'D7'].entries())
      tone(out, at + 1.15 + i * 0.07, { wave: 'sine', freq: hz(name), dur: 0.5, peak: 0.07 })
  },
  laugh,
  victory: (_mix, out, at) => {
    const lead: readonly (readonly [string, number, number])[] = [
      ['C5', 0, 0.1],
      ['E5', 0.12, 0.1],
      ['G5', 0.24, 0.1],
      ['C6', 0.36, 0.32],
      ['A5', 0.72, 0.12],
      ['B5', 0.86, 0.12],
      ['C6', 1.0, 1.3],
    ]

    for (const [name, start, dur] of lead)
      tone(out, at + start, { wave: 'square', freq: hz(name), dur, peak: 0.1, hold: true })

    for (const name of ['E5', 'G5'])
      tone(out, at + 1.0, { wave: 'square', freq: hz(name), dur: 1.3, peak: 0.05, hold: true })
    tone(out, at, { wave: 'triangle', freq: hz('C3'), dur: 0.68, peak: 0.3, hold: true })
    tone(out, at + 0.72, { wave: 'triangle', freq: hz('G3'), dur: 0.26, peak: 0.3, hold: true })
    tone(out, at + 1.0, { wave: 'triangle', freq: hz('C3'), dur: 1.3, peak: 0.3, hold: true })
  },
  /**
   * The Aviary's bell, rung by the owl: three slow tolls of a church bell. Each strike sounds a bell's own
   * partials at once (a hum an octave below the note, a minor third and a fifth above it, and the octave),
   * the low ones ringing on long after the bright ones have gone.
   */
  bell: (_mix, out, at) => {
    for (const strike of BELL_TOLLS) {
      for (const [ratio, dur, peak] of BELL_PARTIALS)
        tone(out, at + strike, { wave: 'sine', freq: BELL_HZ * ratio, dur, peak })

      // The clapper: a short, bright knock at the start of each toll.
      tone(out, at + strike, { wave: 'triangle', freq: BELL_HZ * 5.4, dur: 0.08, peak: 0.05 })
    }
  },
  /** The owl setting off on an errand: a short hoot, then a longer one. */
  hoot: (_mix, out, at) => {
    tone(out, at, { wave: 'sine', freq: 392, to: 349, dur: 0.14, peak: 0.16, hold: true })
    tone(out, at + 0.2, { wave: 'sine', freq: 392, to: 311, dur: 0.34, peak: 0.16, hold: true })
  },
  /** Settling into bed: a slow, sinking lullaby of three soft notes. */
  sleep: (_mix, out, at) => {
    for (const [i, name] of ['E5', 'C5', 'G4'].entries())
      tone(out, at + i * 0.32, { wave: 'sine', freq: hz(name), dur: 0.5, peak: 0.12 })
  },
  /** Waking to a letter: a bright, rising morning chime. */
  wake: (_mix, out, at) => {
    for (const [i, name] of ['G4', 'C5', 'E5'].entries())
      tone(out, at + i * 0.1, { wave: 'triangle', freq: hz(name), dur: 0.3, peak: 0.16 })
  },
  /** The owl hopping out of reach: three quick wingbeats, each a soft puff of air. */
  flutter: (mix, out, at) => {
    for (const beat of [0, 0.08, 0.16])
      hiss(mix, out, at + beat, { filter: 'bandpass', freq: 700, to: 350, q: 0.8, dur: 0.06, peak: 0.22 })
  },
  /** A text box popping open: two quick rising blips. */
  dialogOpen: (_mix, out, at) => {
    tone(out, at, { wave: 'square', freq: hz('E5'), dur: 0.05, peak: 0.07, hold: true })
    tone(out, at + 0.055, { wave: 'square', freq: hz('B5'), dur: 0.07, peak: 0.07, hold: true })
  },
  /** Turning to the next page of a text box: one soft tick. */
  dialogNext: (_mix, out, at) => tone(out, at, { wave: 'square', freq: hz('A5'), dur: 0.04, peak: 0.05 }),
  /** Pomerium says yes: the gate swings open with a bright rising chord. */
  gateOpen: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 700, to: 300, attack: 0.06, dur: 0.35, peak: 0.25 })

    for (const [i, name] of ['G4', 'C5', 'E5', 'G5'].entries())
      tone(out, at + i * 0.06, { wave: 'triangle', freq: hz(name), dur: 0.22, peak: 0.2 })
  },
  /** The gate swinging shut behind the player: a soft wooden thud. */
  gateClose: (mix, out, at) => {
    tone(out, at, { wave: 'sine', freq: 120, to: 50, dur: 0.15, peak: 0.3 })
    hiss(mix, out, at, { filter: 'lowpass', freq: 500, dur: 0.1, peak: 0.25 })
  },
  /** Pomerium says no: a gate that won't budge, then a low, sour two-part buzzer. */
  denied: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 400, dur: 0.12, peak: 0.4 })

    for (const [start, dur] of [
      [0.05, 0.12],
      [0.22, 0.26],
    ] as const)
      for (const freq of [147, 156])
        tone(out, at + start, { wave: 'square', freq, dur, peak: 0.07, hold: true })
  },
  /** The house's door swinging open: a short wooden creak. */
  doorOpen: (mix, out, at) => {
    tone(out, at, { wave: 'sawtooth', freq: 180, to: 260, dur: 0.18, peak: 0.04 })
    hiss(mix, out, at, { filter: 'bandpass', freq: 900, to: 1400, q: 3, attack: 0.03, dur: 0.18, peak: 0.12 })
  },
  /** The door falling shut: a soft thud and the latch clicking. */
  doorClose: (mix, out, at) => {
    tone(out, at, { wave: 'sine', freq: 110, to: 55, dur: 0.12, peak: 0.25 })
    hiss(mix, out, at, { filter: 'lowpass', freq: 600, dur: 0.08, peak: 0.2 })
    tone(out, at + 0.07, { wave: 'square', freq: 1900, dur: 0.02, peak: 0.04 })
  },
  /** Someone else eating: two small crunches, never quite the same twice, quieter than the player's chomp. */
  munch: (mix, out, at) => {
    for (const bite of [0, 0.14 + Math.random() * 0.05]) {
      const freq = 1200 + Math.random() * 800

      hiss(mix, out, at + bite, { filter: 'bandpass', freq, to: freq / 2, q: 1.2, dur: 0.06, peak: 0.3 })
      tone(out, at + bite, { wave: 'square', freq: 190, to: 120, dur: 0.05, peak: 0.04 })
    }
  },
  clang: (_mix, out, at) => {
    tone(out, at, { wave: 'square', freq: 1180, dur: 0.25, peak: 0.05 })
    tone(out, at, { wave: 'triangle', freq: 1770, dur: 0.3, peak: 0.12 })
  },
  // A sword landing on a stuffed practice dummy: a dull knock, with none of the rock's ring.
  thud: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 900, to: 200, dur: 0.12, peak: 0.35 })
    tone(out, at, { wave: 'sine', freq: 150, to: 70, dur: 0.14, peak: 0.4 })
  },
  smash: (mix, out, at) => {
    hiss(mix, out, at, { filter: 'lowpass', freq: 2400, to: 250, dur: 0.32, peak: 0.7 })
    tone(out, at, { wave: 'sine', freq: 130, to: 40, dur: 0.25, peak: 0.45 })
  },
}

// ── Music ───────────────────────────────────────────────────────────────────────────────────

/**
 * A loop for the music scheduler. Notes are written 'C5:4', a pitch and a length in sixteenth
 * notes; '-' is a rest and '|' marks a bar for the reader.
 */
interface Track {
  readonly bpm: number
  readonly lead: string
  readonly bass: string
  /** One bar of sixteenths, repeated: k kick, s snare, h hat, . nothing. */
  readonly drums: string
}

/** A bar of bass in eighths: root, octave, fifth, octave, twice over. */
const pump = (root: string, fifth: string, octave: string) =>
  `${root}:2 ${octave}:2 ${fifth}:2 ${octave}:2 `.repeat(2)

const C = pump('C3', 'G3', 'C4')
const Am = pump('A2', 'E3', 'A3')
const F = pump('F2', 'C3', 'F3')
const G = pump('G2', 'D3', 'G3')
const E = pump('E2', 'B2', 'E3')
const Dm = pump('D3', 'A3', 'D4')

/** The overworld: a heroic tune in C, then a wandering one in A minor that leads back home. */
const OVERWORLD: Track = {
  bpm: 132,
  lead: `C5:4 G4:4 C5:2 D5:2 E5:4 | F5:4 E5:2 D5:2 E5:8 | A4:4 C5:4 F5:2 E5:2 D5:4 | G4:4 B4:2 C5:2 D5:8 |
    C5:4 G4:4 C5:2 D5:2 E5:4 | F5:4 G5:2 A5:2 G5:8 | F5:2 E5:2 D5:2 C5:2 A4:4 B4:4 | C5:12 -:4 |
    A4:4 C5:4 E5:4 A5:4 | G5:4 F5:2 E5:2 D5:8 | F4:4 A4:4 C5:4 F5:4 | E5:4 D5:2 C5:2 B4:8 |
    A4:4 C5:4 E5:4 A5:4 | B5:4 A5:2 G5:2 A5:8 | G5:2 F5:2 E5:2 D5:2 C5:4 D5:4 | B4:4 G4:4 D5:8`,
  bass: [C, Am, F, G, C, F, G, C, Am, G, F, E, Am, F, G, G].join(''),
  drums: 'k.h.s.h.k.hks.h.',
}

/** Played over the fireworks: the same kingdom, faster and brighter. */
const CELEBRATION: Track = {
  bpm: 150,
  lead: `C5:2 E5:2 G5:2 C6:2 G5:2 E5:2 G5:4 | A5:2 F5:2 A5:2 C6:2 A5:4 G5:4 |
    F5:2 A5:2 G5:2 E5:2 D5:2 F5:2 E5:2 C5:2 | D5:2 G5:2 B5:2 D6:2 C6:4 B5:4 |
    C6:2 B5:2 A5:2 G5:2 E5:2 G5:2 C6:4 | A5:2 C6:2 F6:2 C6:2 A5:4 F5:4 |
    G5:2 F5:2 E5:2 D5:2 G5:2 A5:2 B5:4 | C6:8 G5:2 E5:2 C5:4`,
  bass: [C, F, Dm, G, C, F, G, C].join(''),
  drums: 'k.h.s.hkk.h.s.h.',
}

interface Score {
  /** Each note's pitch (null for a rest) and length, by the sixteenth it starts on. */
  readonly notes: ReadonlyMap<number, { readonly freq: number | null; readonly steps: number }>
  readonly length: number
}

function score(sequence: string): Score {
  const notes = new Map<number, { readonly freq: number | null; readonly steps: number }>()
  let length = 0

  for (const token of sequence.split(/\s+/)) {
    if (!token || token === '|') continue
    const [name = '-', steps = '1'] = token.split(':')
    notes.set(length, { freq: name === '-' ? null : hz(name), steps: Number(steps) })
    length += Number(steps)
  }

  return { notes, length }
}

function drum(mix: Mixer, out: AudioNode, at: number, hit: string | undefined) {
  if (hit === 'k') tone(out, at, { wave: 'sine', freq: 150, to: 45, dur: 0.12, peak: 0.7 })

  if (hit === 's') hiss(mix, out, at, { filter: 'highpass', freq: 1500, dur: 0.1, peak: 0.3 })

  if (hit === 'h') hiss(mix, out, at, { filter: 'highpass', freq: 7000, dur: 0.03, peak: 0.12 })
}

/** Queues the track's notes a little ahead of time, so timers that wake late never miss a beat. */
function startTrack(mix: Mixer, track: Track): Playing {
  const ctx = mix.ctx
  const out = ctx.createGain()
  const lead = score(track.lead)
  const bass = score(track.bass)
  const step = 60 / track.bpm / 4
  let index = 0
  let at = ctx.currentTime + 0.05

  out.connect(mix.music)

  const tick = () => {
    // Fell behind (the tab slept): pick up from now rather than rushing through the backlog.
    if (at < ctx.currentTime) at = ctx.currentTime + 0.05

    while (at < ctx.currentTime + LOOKAHEAD_S) {
      const melody = lead.notes.get(index % lead.length)
      const low = bass.notes.get(index % bass.length)

      if (melody?.freq)
        tone(out, at, {
          wave: 'square',
          freq: melody.freq,
          dur: melody.steps * step * 0.9,
          peak: 0.1,
          hold: true,
        })

      if (low?.freq)
        tone(out, at, {
          wave: 'triangle',
          freq: low.freq,
          dur: low.steps * step * 0.8,
          peak: 0.28,
          hold: true,
        })
      drum(mix, out, at, track.drums[index % track.drums.length])
      index++
      at += step
    }
  }

  tick()

  return { track, out, timer: setInterval(tick, TICK_MS) }
}

function stopTrack(mix: Mixer, current: Playing) {
  clearInterval(current.timer)
  current.out.gain.setTargetAtTime(0, mix.ctx.currentTime, 0.08)
  setTimeout(() => current.out.disconnect(), 600)
}

/**
 * What should be playing: the overworld on the title screen and while exploring (it carries on
 * unbroken from one to the other), a party at the end, and silence after a phish or under the fanfare.
 */
function trackFor(game: QuestState): Track | undefined {
  if (game.phished || game.finale) return undefined

  return game.celebrating ? CELEBRATION : OVERWORLD
}

function syncMusic() {
  if (!mixer) return
  const wanted = settings.music ? trackFor(quest.get()) : undefined

  if (wanted === playing?.track) return

  if (playing) stopTrack(mixer, playing)
  playing = wanted && startTrack(mixer, wanted)
}

let shownDialog: QuestState['dialog'] = null
let shownDeny: QuestState['deny'] = null

/** Text boxes blip as they open and as each page turns, whoever opened them. */
function syncDialog() {
  const { dialog } = quest.get()
  const before = shownDialog

  shownDialog = dialog

  if (!dialog || dialog === before) return
  sfx(before && before.pages === dialog.pages ? 'dialogNext' : 'dialogOpen')
}

/** The denial screen buzzes as it opens, whatever was refused: a gate, a book or the ledger. */
function syncDeny() {
  const { deny } = quest.get()
  const before = shownDeny

  shownDeny = deny

  if (deny && !before) sfx('denied')
}

// ── Setup ───────────────────────────────────────────────────────────────────────────────────

/** Tells the UI whether the browser is still holding audio back. */
function notify() {
  const blocked = 'AudioContext' in globalThis && mixer?.ctx.state !== 'running'

  state = { ...settings, blocked }

  for (const listener of listeners) listener()
}

/**
 * Builds the mixer. Browsers that allow autoplay start it straight away; the rest keep it suspended
 * until the player presses a key or taps (see unlock).
 */
function createMixer() {
  if (!mixer) {
    if (!('AudioContext' in globalThis)) return
    const ctx = new AudioContext()
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const samples = noise.getChannelData(0)

    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const master = ctx.createGain()
    const music = ctx.createGain()
    const effects = ctx.createGain()
    // Square waves are bright; softening the music keeps it behind the game.
    const soften = ctx.createBiquadFilter()

    soften.type = 'lowpass'
    soften.frequency.value = 3200
    music.gain.value = settings.music ? LEVEL.music : 0
    effects.gain.value = settings.effects ? LEVEL.effects : 0
    // A limiter on the way out, so sounds stacking up can never clip.
    const limiter = ctx.createDynamicsCompressor()

    limiter.threshold.value = -3
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.003
    limiter.release.value = 0.1
    music.connect(soften).connect(master)
    effects.connect(master)
    master.connect(limiter).connect(ctx.destination)
    mixer = { ctx, music, effects, noise }
    ctx.addEventListener('statechange', notify)
  }

  syncMusic()
}

/** Starts audio on a key press or tap, which every browser accepts. */
function unlock() {
  createMixer()

  if (mixer?.ctx.state === 'suspended' && document.visibilityState === 'visible') void mixer.ctx.resume()
}

/** Plays a sound effect, if effects are on and the player has pressed something yet. */
export function sfx(effect: Effect) {
  if (!mixer || !settings.effects) return
  EFFECTS[effect](mixer, mixer.effects, mixer.ctx.currentTime + 0.01)
}

/** Starts listening for the first key press or tap, and for the game's state to pick the music. */
export function startSound() {
  const onVisibility = () => {
    if (!mixer) return

    // A hidden tab's timers slow to a crawl, so the music would stutter; pause it instead.
    if (document.visibilityState === 'hidden') void mixer.ctx.suspend()
    else void mixer.ctx.resume()
  }

  const gestures = ['keydown', 'pointerdown'] as const

  for (const gesture of gestures) addEventListener(gesture, unlock, { capture: true })
  document.addEventListener('visibilitychange', onVisibility)

  const unsubscribe = quest.subscribe(() => {
    syncMusic()
    syncDialog()
    syncDeny()
  })

  createMixer()
  notify()

  return () => {
    for (const gesture of gestures) removeEventListener(gesture, unlock, { capture: true })
    document.removeEventListener('visibilitychange', onVisibility)
    unsubscribe()
  }
}

export const sound = {
  get: () => state,
  subscribe: (listener: () => void) => {
    listeners.add(listener)

    return () => listeners.delete(listener)
  },
  toggle: (setting: keyof SoundSettings) => {
    settings = { ...settings, [setting]: !settings[setting] }
    saveSettings(settings)

    if (mixer) {
      const now = mixer.ctx.currentTime

      mixer.music.gain.setTargetAtTime(settings.music ? LEVEL.music : 0, now, 0.05)
      mixer.effects.gain.setTargetAtTime(settings.effects ? LEVEL.effects : 0, now, 0.05)
    }

    syncMusic()
    notify()
  },
  /** For a "play music" button: the click itself is the gesture the browser waits for. */
  unlock,
}

export function useSound(): SoundState {
  return useSyncExternalStore(sound.subscribe, sound.get, sound.get)
}
