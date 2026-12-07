// Frame-level pitch analysis: loudness gate → MPM (Pitchy) → clarity & range gates.
// Pure (no browser APIs) so it can be tested in Node and later moved into a Worker.
import { PitchDetector } from 'pitchy';

export interface DetectorProfile {
  id: 'voice' | 'guitar';
  /** Analysis window in samples (power of two). */
  windowSize: number;
  hopSize: number;
  minFreq: number;
  maxFreq: number;
  /** MPM clarity (0–1) required to accept a frame as pitched. */
  minClarity: number;
  /** Frames quieter than this (dBFS RMS) are treated as silence. */
  minRmsDb: number;
  /** High-pass filter applied before analysis (Hz). */
  highpassHz: number;
}

export const VOICE_PROFILE: DetectorProfile = {
  id: 'voice',
  windowSize: 2048,
  hopSize: 1024,
  minFreq: 65, // C2 — below most adult singing
  maxFreq: 1100, // ~C♯6
  minClarity: 0.9,
  minRmsDb: -50,
  highpassHz: 60,
};

export const GUITAR_PROFILE: DetectorProfile = {
  id: 'guitar',
  windowSize: 4096, // ≥ 4 periods of low E2 (82 Hz) at 48 kHz
  hopSize: 1024,
  minFreq: 70,
  maxFreq: 1000,
  minClarity: 0.85,
  minRmsDb: -55,
  highpassHz: 50,
};

export interface FrameAnalysis {
  /** Detected fundamental in Hz, or null when unvoiced / unreliable. */
  freq: number | null;
  clarity: number;
  rmsDb: number;
}

export function rmsDb(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / Math.max(1, samples.length));
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

export class FrameAnalyzer {
  readonly profile: DetectorProfile;
  private detector: PitchDetector<Float32Array>;

  constructor(profile: DetectorProfile) {
    this.profile = profile;
    this.detector = PitchDetector.forFloat32Array(profile.windowSize);
    // We do our own loudness gating, so disable Pitchy's.
    this.detector.minVolumeAbsolute = 0;
  }

  analyze(samples: Float32Array, sampleRate: number): FrameAnalysis {
    const p = this.profile;
    const level = rmsDb(samples);
    if (samples.length !== p.windowSize || level < p.minRmsDb) {
      return { freq: null, clarity: 0, rmsDb: level };
    }
    const [freq, clarity] = this.detector.findPitch(samples, sampleRate);
    const ok = Number.isFinite(freq) && clarity >= p.minClarity && freq >= p.minFreq && freq <= p.maxFreq;
    return { freq: ok ? freq : null, clarity, rmsDb: level };
  }
}
