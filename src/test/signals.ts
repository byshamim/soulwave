// Deterministic synthetic test signals.
import { rng } from '../audio/instruments/random';
export { rng };

/** Sum of harmonics: amps[k] is the amplitude of harmonic k+1. */
export function harmonic(freq: number, sr: number, n: number, amps: number[] = [1], opts: { gain?: number; noise?: number; seed?: number; phase?: number } = {}): Float32Array {
  const out = new Float32Array(n);
  const r = rng(opts.seed ?? 7);
  const norm = amps.reduce((a, b) => a + Math.abs(b), 0) || 1;
  const gain = opts.gain ?? 0.5;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < amps.length; k++) v += amps[k] * Math.sin((2 * Math.PI * freq * (k + 1) * i) / sr + (opts.phase ?? 0) * (k + 1));
    out[i] = (gain * v) / norm + (opts.noise ?? 0) * (r() * 2 - 1);
  }
  return out;
}

export const sine = (freq: number, sr: number, n: number, gain = 0.5) => harmonic(freq, sr, n, [1], { gain });

/** Sawtooth-like voice: 1/k harmonic rolloff. */
export const voiceLike = (freq: number, sr: number, n: number, gain = 0.5) =>
  harmonic(freq, sr, n, Array.from({ length: 12 }, (_, k) => 1 / (k + 1)), { gain });

export function noise(n: number, gain: number, seed = 3): Float32Array {
  const r = rng(seed);
  return Float32Array.from({ length: n }, () => gain * (r() * 2 - 1));
}

export const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

export interface SungNoteOptions {
  midi: number;
  /** Offset from the note, cents. */
  cents?: number;
  durationSec?: number;
  /** Silence before the note, seconds. */
  leadSec?: number;
  vibratoCents?: number;
  vibratoHz?: number;
  /** Start this many cents away and glide to the pitch over `scoopSec`. */
  scoopCents?: number;
  scoopSec?: number;
  /** Linear pitch change over the note, cents. */
  driftCents?: number;
  /** Random pitch wobble (smoothed), cents. */
  wobbleCents?: number;
  noise?: number;
  gain?: number;
  seed?: number;
  a4?: number;
}

/** A voice-like sung note with vibrato, scoop, drift and wobble — phase-continuous. */
export function sungNote(sr: number, o: SungNoteOptions): Float32Array {
  const lead = Math.round((o.leadSec ?? 0.3) * sr);
  const n = Math.round((o.durationSec ?? 2) * sr);
  const out = new Float32Array(lead + n + Math.round(0.3 * sr));
  const r = rng(o.seed ?? 9);
  const a4 = o.a4 ?? 440;
  const amps = Array.from({ length: 10 }, (_, k) => 1 / (k + 1));
  const norm = amps.reduce((a, b) => a + b, 0);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let c = (o.cents ?? 0) + (o.driftCents ?? 0) * (t / ((o.durationSec ?? 2) || 1));
    c += (o.vibratoCents ?? 0) * Math.sin(2 * Math.PI * (o.vibratoHz ?? 5.5) * t);
    if (o.scoopCents && t < (o.scoopSec ?? 0.15)) c += o.scoopCents * (1 - t / (o.scoopSec ?? 0.15));
    if (o.wobbleCents) {
      // Irregular slow pitch wander (sum of incommensurate sines).
      c += (o.wobbleCents * (Math.sin(2 * Math.PI * 1.3 * t) + 0.7 * Math.sin(2 * Math.PI * 2.9 * t + 1) + 0.5 * Math.sin(2 * Math.PI * 0.7 * t + 2))) / 1.5;
    }
    const f = a4 * Math.pow(2, (o.midi + c / 100 - 69) / 12);
    phase += (2 * Math.PI * f) / sr;
    let v = 0;
    for (let k = 0; k < amps.length; k++) v += amps[k] * Math.sin((k + 1) * phase);
    const env = Math.min(1, t / 0.04, (n - i) / sr / 0.05);
    out[lead + i] = ((o.gain ?? 0.4) * env * v) / norm + (o.noise ?? 0) * (r() * 2 - 1);
  }
  return out;
}

/** Crude room: three feedback combs (≈ 0.4 s decay) mixed under the dry signal. */
export function room(x: Float32Array, wet = 0.35, sampleRate = 48000): Float32Array {
  const out = Float32Array.from(x);
  for (const [ms, g] of [[29.7, 0.75], [37.1, 0.72], [41.1, 0.7]] as const) {
    const d = Math.round((ms / 1000) * sampleRate);
    const buf = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) buf[i] = x[i] + (i >= d ? g * buf[i - d] : 0);
    for (let i = 0; i < x.length; i++) out[i] += (wet / 3) * buf[i] * 0.3;
  }
  return out;
}
