// Session-level pitch metrics. Objective numbers only — no artistic judgement.
import { freqToMidi } from '../../music/notes';

/** Middle value (mean of the two middle values for even length). Does not modify `values`. */
export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

/** Rolling window of recent raw pitch values (in cents) for a live "steadiness" readout. */
export class SteadinessWindow {
  private values: { t: number; cents: number }[] = [];
  constructor(private windowSec = 1) {}

  push(t: number, freq: number | null): void {
    if (freq !== null) this.values.push({ t, cents: 1200 * Math.log2(freq) });
    while (this.values.length && t - this.values[0].t > this.windowSec) this.values.shift();
  }

  /** Standard deviation in cents, or null if fewer than ~0.4 s of voiced frames. */
  value(minCount = 18): number | null {
    if (this.values.length < minCount) return null;
    return stdDev(this.values.map((v) => v.cents));
  }

  clear(): void {
    this.values = [];
  }
}

export interface PitchSummary {
  durationSec: number;
  voicedSec: number;
  targetMidi: number | null;
  /** Share of voiced time within ±tolerance of the target (or nearest note when no target), 0–100. */
  withinTolerancePct: number | null;
  meanAbsCents: number | null;
  /** Median of 1-second steadiness values (cents SD). Lower = steadier. */
  steadinessCents: number | null;
  /** Lowest / highest note (whole MIDI number) held for at least `rangeHoldSec`. */
  lowestMidi: number | null;
  highestMidi: number | null;
  toleranceCents: number;
}

export class PitchSessionStats {
  private durationSec = 0;
  private voicedSec = 0;
  private withinSec = 0;
  private absCentsSum = 0;
  private absCentsN = 0;
  private lowest = Infinity;
  private highest = -Infinity;
  private bucket: number[] = [];
  private bucketStart = 0;
  private steadinessValues: number[] = [];
  private runNote: number | null = null;
  private runSec = 0;

  constructor(
    private targetMidi: number | null,
    private a4 = 440,
    private toleranceCents = 20,
    /** A note must be held this long to count towards the range (ignores scoops/slides). */
    private rangeHoldSec = 0.25,
  ) {}

  /** Change the target note for subsequent frames (null = nearest note). */
  setTarget(midi: number | null): void {
    this.targetMidi = midi;
  }

  /** Add one analysis frame. `t` in seconds, `dt` frame duration in seconds. */
  add(t: number, dt: number, smoothedFreq: number | null, rawFreq: number | null): void {
    this.durationSec += dt;
    if (t - this.bucketStart >= 1) this.flushBucket(t);
    if (smoothedFreq === null) {
      this.runNote = null;
      this.runSec = 0;
      return;
    }

    this.voicedSec += dt;
    const midi = freqToMidi(smoothedFreq, this.a4);
    const ref = this.targetMidi ?? Math.round(midi);
    const cents = (midi - ref) * 100;
    if (Math.abs(cents) <= this.toleranceCents) this.withinSec += dt;
    this.absCentsSum += Math.abs(cents);
    this.absCentsN++;
    const note = Math.round(midi);
    if (note === this.runNote) this.runSec += dt;
    else {
      this.runNote = note;
      this.runSec = dt;
    }
    if (this.runSec >= this.rangeHoldSec) {
      this.lowest = Math.min(this.lowest, note);
      this.highest = Math.max(this.highest, note);
    }
    if (rawFreq !== null) this.bucket.push(1200 * Math.log2(rawFreq));
  }

  private flushBucket(t: number): void {
    if (this.bucket.length >= 18) this.steadinessValues.push(stdDev(this.bucket));
    this.bucket = [];
    this.bucketStart = t;
  }

  /** Read-only: safe to call repeatedly during a session. */
  summary(): PitchSummary {
    const all = [...this.steadinessValues];
    if (this.bucket.length >= 18) all.push(stdDev(this.bucket));
    const s = all.sort((a, b) => a - b);
    const voiced = this.absCentsN > 0;
    return {
      durationSec: this.durationSec,
      voicedSec: this.voicedSec,
      targetMidi: this.targetMidi,
      withinTolerancePct: voiced ? (100 * this.withinSec) / this.voicedSec : null,
      meanAbsCents: voiced ? this.absCentsSum / this.absCentsN : null,
      steadinessCents: s.length ? s[s.length >> 1] : null,
      lowestMidi: Number.isFinite(this.lowest) ? this.lowest : null,
      highestMidi: Number.isFinite(this.highest) ? this.highest : null,
      toleranceCents: this.toleranceCents,
    };
  }
}
