// Turns noisy per-frame detections into a stable pitch track:
//  • onset confirmation — a note must be seen in `onsetFrames` consecutive frames
//  • release hang-over — short dropouts (breath noise, consonants) don't blank the display
//  • leap guard — a sudden jump > `leapCents` must persist `leapFrames` frames to be
//    accepted; this suppresses one-off octave errors but still follows real leaps
//  • median smoothing over the last `medianFrames` accepted frames
import type { FrameAnalysis } from './detector';
import { median } from './stats';

export interface TrackerOptions {
  onsetFrames: number;
  releaseFrames: number;
  leapCents: number;
  leapFrames: number;
  medianFrames: number;
}

export const DEFAULT_TRACKER_OPTIONS: TrackerOptions = {
  onsetFrames: 2,
  releaseFrames: 3,
  leapCents: 1000,
  leapFrames: 3,
  medianFrames: 5,
};

export interface TrackedPitch {
  /** Smoothed frequency (Hz) or null when no stable pitch. */
  freq: number | null;
  /** The accepted, unsmoothed frame frequency (for steadiness metrics). Null if this frame was rejected. */
  rawFreq: number | null;
}

const toCents = (f: number) => 1200 * Math.log2(f);
const fromCents = (c: number) => Math.pow(2, c / 1200);

export class PitchTracker {
  private opts: TrackerOptions;
  private history: number[] = [];
  private pending: number[] = [];
  private leapCandidates: number[] = [];
  private unvoicedRun = 0;
  private current: number | null = null;

  constructor(opts: Partial<TrackerOptions> = {}) {
    this.opts = { ...DEFAULT_TRACKER_OPTIONS, ...opts };
  }

  reset(): void {
    this.history = [];
    this.pending = [];
    this.leapCandidates = [];
    this.unvoicedRun = 0;
    this.current = null;
  }

  push(frame: FrameAnalysis): TrackedPitch {
    const o = this.opts;
    if (frame.freq === null) {
      this.pending = [];
      this.leapCandidates = [];
      this.unvoicedRun++;
      if (this.unvoicedRun > o.releaseFrames) {
        this.history = [];
        this.current = null;
      }
      return { freq: this.current, rawFreq: null };
    }

    this.unvoicedRun = 0;
    const c = toCents(frame.freq);

    // No active note: wait for onset confirmation.
    if (this.history.length === 0) {
      this.pending.push(c);
      if (this.pending.length < o.onsetFrames) return { freq: null, rawFreq: null };
      const spread = Math.max(...this.pending) - Math.min(...this.pending);
      if (spread > o.leapCents) {
        this.pending = [c];
        return { freq: null, rawFreq: null };
      }
      this.history = [...this.pending];
      this.pending = [];
      return this.emit(c);
    }

    // Active note: guard against sudden large jumps (typical octave errors).
    const ref = median(this.history);
    if (Math.abs(c - ref) > o.leapCents) {
      this.leapCandidates.push(c);
      if (this.leapCandidates.length < o.leapFrames) return { freq: this.current, rawFreq: null };
      this.history = [...this.leapCandidates];
      this.leapCandidates = [];
      return this.emit(c);
    }
    this.leapCandidates = [];
    this.history.push(c);
    if (this.history.length > o.medianFrames) this.history.shift();
    return this.emit(c);
  }

  private emit(rawCents: number): TrackedPitch {
    this.current = fromCents(median(this.history));
    return { freq: this.current, rawFreq: fromCents(rawCents) };
  }
}
