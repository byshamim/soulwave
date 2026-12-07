import { describe, expect, it } from 'vitest';
import { FrameAnalyzer, GUITAR_PROFILE, VOICE_PROFILE } from '../pitch/detector';
import { midiToFreq } from '../../music/notes';
import { GUITAR_MAX_MIDI, renderNote, type InstrumentId } from './synth';

const SR = 48000;
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

function detectAt(samples: Float32Array, startSec: number): number | null {
  const an = new FrameAnalyzer(VOICE_PROFILE);
  const i = Math.round(startSec * SR);
  return an.analyze(samples.slice(i, i + VOICE_PROFILE.windowSize), SR).freq;
}

describe('instrument synths (reference tones)', () => {
  it('guitar: the low open strings E2, A2, D3 (Tuner references) are detected within ±3 cents', () => {
    for (const midi of [40, 45, 50]) {
      const f = midiToFreq(midi);
      const s = renderNote('guitar', f, SR, 2);
      for (const t of [0.15, 0.8]) {
        const i = Math.round(t * SR);
        const got = new FrameAnalyzer(GUITAR_PROFILE).analyze(s.slice(i, i + GUITAR_PROFILE.windowSize), SR).freq;
        expect(got, `midi ${midi} @${t}s`).not.toBeNull();
        expect(Math.abs(cents(got!, f)), `midi ${midi} @${t}s`).toBeLessThan(3);
      }
    }
  });

  for (const inst of ['piano', 'guitar'] as InstrumentId[]) {
    const top = inst === 'guitar' ? GUITAR_MAX_MIDI : 84;
    it(`${inst}: every note from E3 to its top note is detected within ±3 cents`, () => {
      for (let midi = 52; midi <= top; midi++) {
        const f = midiToFreq(midi);
        const s = renderNote(inst, f, SR, 1.2);
        for (const t of [0.15, 0.6]) {
          const got = detectAt(s, t);
          expect(got, `${inst} midi ${midi} @${t}s`).not.toBeNull();
          expect(Math.abs(cents(got!, f)), `${inst} midi ${midi} @${t}s`).toBeLessThan(3);
        }
      }
    });

    it(`${inst}: is normalised, finite and fades to silence`, () => {
      const s = renderNote(inst, 220, SR, 1);
      let peak = 0;
      for (const v of s) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(0.8001);
      expect(Math.abs(s[s.length - 1])).toBeLessThan(1e-3);
    });
  }

  it('is deterministic', () => {
    expect(renderNote('guitar', 196, SR, 0.3)).toEqual(renderNote('guitar', 196, SR, 0.3));
  });
});
