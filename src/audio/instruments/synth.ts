// Offline instrument renderers: pure functions that return PCM samples.
// No sample libraries, no downloads — everything is synthesised, so there are
// no asset licences to manage. These are teaching references, not concert
// instruments: the requirement is an exact, stable, clearly audible pitch.
//
//  • Plucked string ("guitar"): Karplus–Strong with a first-order Thiran
//    all-pass for fractional-delay tuning (pitch error < 1 cent), a pick-position
//    comb and a light body resonance.
//  • Piano: additive synthesis with three slightly detuned strings per note,
//    stiff-string inharmonicity, frequency-dependent two-stage decay and a short
//    hammer noise. The fundamental is placed exactly on the target frequency.
//
// Sampled instruments (e.g. Salamander Grand Piano, CC-BY) are a later,
// optional upgrade — see docs/AUDIO_ENGINE_V2.md.
import { rng } from './random';

export type InstrumentId = 'piano' | 'guitar';

/** Highest note the guitar reference plays (A5, near the top of a real acoustic's neck). Above it, use piano. */
export const GUITAR_MAX_MIDI = 81;

export interface RenderOptions {
  /** Peak level after normalisation, 0–1. */
  gain?: number;
  /** Fade-out at the end, seconds. */
  release?: number;
  seed?: number;
}

/** Linear fade-in/out and peak normalisation, in place. */
function finish(out: Float32Array, sr: number, gain: number, attack: number, release: number): Float32Array {
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const k = peak > 0 ? gain / peak : 0;
  const a = Math.max(1, Math.round(attack * sr));
  const r = Math.max(1, Math.round(release * sr));
  for (let i = 0; i < out.length; i++) {
    let e = k;
    if (i < a) e *= i / a;
    const fromEnd = out.length - 1 - i;
    if (fromEnd < r) e *= fromEnd / r;
    out[i] *= e;
  }
  return out;
}

/** Direct-form biquad band-pass (RBJ cookbook, constant 0 dB peak gain). */
function bandpass(input: Float32Array, sr: number, f0: number, q: number): Float32Array {
  const w = (2 * Math.PI * f0) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
  }
  return out;
}

/**
 * Karplus–Strong plucked string.
 * Loop: delay N → two-point average (0.5 sample) → Thiran all-pass (d samples) → gain.
 * N + 0.5 + d = sampleRate / freq, with d ∈ [0.5, 1.5) for a stable all-pass.
 */
export function renderPluckedString(freq: number, sr: number, durationSec: number, opts: RenderOptions & { brightness?: number; pickPosition?: number; t60?: number } = {}): Float32Array {
  const n = Math.round(durationSec * sr);
  const out = new Float32Array(n);
  const period = sr / freq;
  const N = Math.floor(period - 1);
  const d = period - 0.5 - N; // 0.5 ≤ d < 1.5
  const a = (1 - d) / (1 + d);
  const t60 = opts.t60 ?? Math.max(2.2, 4.5 - (freq - 80) / 200); // lower strings ring longer
  // The averaging filter also damps the fundamental by cos(πf/sr) per period: compensate,
  // so the fundamental decays at the chosen T60 in every register.
  // Capped below 1: the loop gain at DC equals `loss`, so it must stay < 1 to be stable.
  const loss = Math.min(0.9995, Math.pow(10, -3 / (t60 * freq)) / Math.cos((Math.PI * freq) / sr));

  // Excitation: one period of filtered noise, shaped by pick position (comb).
  const r = rng(opts.seed ?? 11);
  const len = Math.max(2, Math.round(period));
  const exc = new Float32Array(len);
  const bright = opts.brightness ?? 0.5; // 0 = dark thumb, 1 = bright pick
  let lp = 0;
  for (let i = 0; i < len; i++) {
    lp += (1 - bright * 0.8) * 0.9 * ((r() * 2 - 1) - lp);
    exc[i] = lp;
  }
  const pick = Math.max(1, Math.round((opts.pickPosition ?? 0.18) * len));
  for (let i = len - 1; i >= pick; i--) exc[i] -= exc[i - pick];

  const line = new Float32Array(N + 2); // circular delay line of y
  let w = 0, vPrev = 0, wPrev = 0, uPrev = 0;
  for (let i = 0; i < n; i++) {
    const v = line[w]; // y[n − N]
    const avg = 0.5 * (v + vPrev);
    const u = a * avg + wPrev - a * uPrev;
    vPrev = v; wPrev = avg; uPrev = u;
    const y = (i < len ? exc[i] : 0) + loss * u;
    line[w] = y;
    w = (w + 1) % N;
    out[i] = y;
  }

  // DC blocker (one-pole high-pass at ~20 Hz).
  const R = 1 - (2 * Math.PI * 20) / sr;
  let xPrev = 0, yPrev = 0;
  for (let i = 0; i < n; i++) {
    const y = out[i] - xPrev + R * yPrev;
    xPrev = out[i];
    yPrev = y;
    out[i] = y;
  }

  // Light "body": two broad resonances mixed under the string.
  const b1 = bandpass(out, sr, 110, 2.5);
  const b2 = bandpass(out, sr, 230, 3);
  for (let i = 0; i < n; i++) out[i] = out[i] + 0.35 * b1[i] + 0.25 * b2[i];
  return finish(out, sr, opts.gain ?? 0.8, 0.002, opts.release ?? 0.08);
}

/** Additive piano-like tone. The fundamental sits exactly on `freq`. */
export function renderPianoNote(freq: number, sr: number, durationSec: number, opts: RenderOptions = {}): Float32Array {
  const n = Math.round(durationSec * sr);
  const out = new Float32Array(n);
  // Stiff-string inharmonicity grows in the upper register.
  const B = 0.00008 * Math.pow(Math.max(1, freq / 110), 0.9);
  const f0 = freq / Math.sqrt(1 + B); // so that partial 1 lands on freq
  const detune = [-0.25, 0, 0.3]; // cents: three unison strings
  const nyq = sr / 2;
  for (const c of detune) {
    const fs = f0 * Math.pow(2, c / 1200);
    for (let k = 1; k <= 24; k++) {
      const fk = k * fs * Math.sqrt(1 + B * k * k);
      if (fk > nyq * 0.9) break;
      const amp = (1 / Math.pow(k, 1.4)) * (k === 1 ? 1 : 0.9) * Math.exp(-((k * freq) / 6000));
      // Two-stage decay: fast "prompt" sound, slower "aftersound"; higher partials die sooner.
      const tauFast = 0.35 / (1 + 0.25 * k) * (220 / Math.max(110, freq)) ** 0.3;
      const tauSlow = 3.2 / (1 + 0.15 * k) * (220 / Math.max(110, freq)) ** 0.5;
      const w = (2 * Math.PI * fk) / sr;
      const phase = (k * 0.7 + c) % (2 * Math.PI);
      const dFast = Math.exp(-1 / (tauFast * sr));
      const dSlow = Math.exp(-1 / (tauSlow * sr));
      let eFast = 0.6 * amp;
      let eSlow = 0.4 * amp;
      for (let i = 0; i < n; i++) {
        out[i] += (eFast + eSlow) * Math.sin(w * i + phase);
        eFast *= dFast;
        eSlow *= dSlow;
      }
    }
  }
  // Hammer: 12 ms of soft noise.
  const r = rng(opts.seed ?? 5);
  const hn = Math.round(0.012 * sr);
  let lp = 0;
  for (let i = 0; i < hn && i < n; i++) {
    lp += 0.3 * ((r() * 2 - 1) - lp);
    out[i] += 0.15 * lp * (1 - i / hn);
  }
  return finish(out, sr, opts.gain ?? 0.8, 0.003, opts.release ?? 0.12);
}

export function renderNote(instrument: InstrumentId, freq: number, sr: number, durationSec: number, opts: RenderOptions = {}): Float32Array {
  return instrument === 'guitar' ? renderPluckedString(freq, sr, durationSec, opts) : renderPianoNote(freq, sr, durationSec, opts);
}
