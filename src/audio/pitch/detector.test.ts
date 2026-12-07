import { describe, expect, it } from 'vitest';
import { FrameAnalyzer, GUITAR_PROFILE, VOICE_PROFILE, rmsDb } from './detector';
import { cents, harmonic, noise, sine, voiceLike } from '../../test/signals';

const voice = new FrameAnalyzer(VOICE_PROFILE);
const guitar = new FrameAnalyzer(GUITAR_PROFILE);

describe('rmsDb', () => {
  it('is about −9 dBFS for a 0.5-amplitude sine and −∞ for silence', () => {
    expect(rmsDb(sine(440, 48000, 2048, 0.5))).toBeCloseTo(-9.03, 1);
    expect(rmsDb(new Float32Array(2048))).toBe(-Infinity);
  });
});

describe('voice profile (MPM)', () => {
  for (const sr of [44100, 48000]) {
    for (const f of [98, 130.81, 196, 261.63, 440, 659.25, 880]) {
      it(`pure sine ${f} Hz @ ${sr} within 3 ¢`, () => {
        const r = voice.analyze(sine(f, sr, 2048), sr);
        expect(r.freq).not.toBeNull();
        expect(Math.abs(cents(r.freq!, f))).toBeLessThan(3);
      });
    }
  }

  for (const f of [110, 174.61, 220, 329.63, 523.25]) {
    it(`harmonic-rich voice-like ${f} Hz — no octave error, within 5 ¢`, () => {
      const r = voice.analyze(voiceLike(f, 48000, 2048), 48000);
      expect(r.freq).not.toBeNull();
      expect(Math.abs(cents(r.freq!, f))).toBeLessThan(5);
    });
  }

  it('tolerates moderate background noise (≈ 20 dB SNR)', () => {
    const r = voice.analyze(harmonic(246.94, 48000, 2048, [1, 0.5, 0.3], { gain: 0.4, noise: 0.04 }), 48000);
    expect(r.freq).not.toBeNull();
    expect(Math.abs(cents(r.freq!, 246.94))).toBeLessThan(8);
  });

  it('returns null for silence', () => {
    expect(voice.analyze(new Float32Array(2048), 48000).freq).toBeNull();
  });

  it('returns null for very quiet input below the gate', () => {
    expect(voice.analyze(sine(220, 48000, 2048, 0.001), 48000).freq).toBeNull();
  });

  it('returns null for white noise (low clarity)', () => {
    expect(voice.analyze(noise(2048, 0.3), 48000).freq).toBeNull();
  });

  it('rejects pitches outside the vocal range', () => {
    expect(voice.analyze(sine(1800, 48000, 2048), 48000).freq).toBeNull();
  });

  it('rejects buffers of the wrong size instead of throwing', () => {
    expect(voice.analyze(sine(220, 48000, 1024), 48000).freq).toBeNull();
  });
});

describe('guitar profile', () => {
  const strings = [82.41, 110, 146.83, 196, 246.94, 329.63];
  for (const f of strings) {
    it(`open string ${f} Hz within 3 ¢`, () => {
      // Plucked strings have strong upper harmonics.
      const r = guitar.analyze(harmonic(f, 48000, 4096, [1, 0.8, 0.6, 0.4, 0.3, 0.2]), 48000);
      expect(r.freq).not.toBeNull();
      expect(Math.abs(cents(r.freq!, f))).toBeLessThan(3);
    });
  }

  it('low E with a 2nd harmonic stronger than the fundamental still reads E2, not E3', () => {
    const r = guitar.analyze(harmonic(82.41, 48000, 4096, [0.6, 1, 0.5, 0.3]), 48000);
    expect(r.freq).not.toBeNull();
    expect(Math.abs(cents(r.freq!, 82.41))).toBeLessThan(5);
  });

  it('detects a string that is 20 ¢ flat', () => {
    const f = 110 * Math.pow(2, -20 / 1200);
    const r = guitar.analyze(harmonic(f, 48000, 4096, [1, 0.7, 0.4]), 48000);
    expect(cents(r.freq!, 110)).toBeCloseTo(-20, 0);
  });
});
