import { describe, expect, it } from 'vitest';
import { PitchTracker } from './tracker';
import type { FrameAnalysis } from './detector';

const f = (freq: number | null): FrameAnalysis => ({ freq, clarity: freq ? 0.95 : 0, rmsDb: -20 });
const run = (t: PitchTracker, freqs: (number | null)[]) => freqs.map((x) => t.push(f(x)).freq);

describe('PitchTracker', () => {
  it('requires two consistent frames before reporting a note', () => {
    const t = new PitchTracker();
    const out = run(t, [220, 220, 220]);
    expect(out[0]).toBeNull();
    expect(out[1]).toBeCloseTo(220, 6);
    expect(out[2]).toBeCloseTo(220, 6);
  });

  it('ignores a single octave-error frame in a held note', () => {
    const t = new PitchTracker();
    const out = run(t, [220, 220, 220, 440, 220, 220]);
    expect(out[3]).toBeCloseTo(220, 6);
    expect(out[5]).toBeCloseTo(220, 6);
  });

  it('follows a genuine leap after it persists for three frames', () => {
    const t = new PitchTracker();
    const out = run(t, [110, 110, 110, 440, 440, 440, 440]);
    expect(out[4]).toBeCloseTo(110, 6);
    expect(out[5]).toBeCloseTo(440, 6);
    expect(out[6]).toBeCloseTo(440, 6);
  });

  it('follows small melodic steps immediately (median of recent frames)', () => {
    const t = new PitchTracker({ medianFrames: 3 });
    const out = run(t, [220, 220, 220, 246.94, 246.94, 246.94]);
    expect(out[5]).toBeCloseTo(246.94, 2);
  });

  it('holds through short dropouts and releases after longer silence', () => {
    const t = new PitchTracker();
    const out = run(t, [220, 220, null, null, 220, null, null, null, null]);
    expect(out[2]).toBeCloseTo(220, 6); // hang-over
    expect(out[3]).toBeCloseTo(220, 6);
    expect(out[4]).toBeCloseTo(220, 6);
    expect(out[8]).toBeNull(); // released after > 3 unvoiced frames
  });

  it('smooths jitter with a median filter', () => {
    const t = new PitchTracker();
    const out = run(t, [220, 221, 219, 260, 220]);
    // 260 Hz is ~290 ¢ away: not a "leap" (<1000 ¢) but the median ignores it.
    expect(out[3]).toBeCloseTo(220.5, 0);
  });
});
