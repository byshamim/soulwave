import { describe, expect, it } from 'vitest';
import { PitchSessionStats, SteadinessWindow, stdDev, median } from './stats';
import { midiToFreq } from '../../music/notes';

const DT = 1024 / 48000;

describe('stdDev', () => {
  it('is zero for constant values and correct for a simple set', () => {
    expect(stdDev([5, 5, 5])).toBe(0);
    expect(stdDev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
  });
});

describe('SteadinessWindow', () => {
  it('measures vibrato depth: ±18 ¢ sine → SD ≈ 12.7 ¢', () => {
    const w = new SteadinessWindow(1);
    for (let i = 0; i < 47; i++) {
      const t = i * DT;
      w.push(t, midiToFreq(57 + (18 / 100) * Math.sin(2 * Math.PI * 5.5 * t)));
    }
    expect(w.value()).toBeGreaterThan(11);
    expect(w.value()).toBeLessThan(14.5);
  });

  it('returns null when there is too little voiced audio', () => {
    const w = new SteadinessWindow(1);
    w.push(0, 220);
    w.push(DT, null);
    expect(w.value()).toBeNull();
  });
});

describe('PitchSessionStats', () => {
  it('summarises time within tolerance of a target', () => {
    const s = new PitchSessionStats(60, 440, 20);
    let t = 0;
    // 2 s on target (+5 ¢), 1 s too high (+40 ¢), 1 s silence
    for (; t < 2; t += DT) s.add(t, DT, midiToFreq(60.05), midiToFreq(60.05));
    for (; t < 3; t += DT) s.add(t, DT, midiToFreq(60.4), midiToFreq(60.4));
    for (; t < 4; t += DT) s.add(t, DT, null, null);
    const r = s.summary();
    expect(r.durationSec).toBeCloseTo(4, 1);
    expect(r.voicedSec).toBeCloseTo(3, 1);
    expect(r.withinTolerancePct).toBeCloseTo(66.7, 0);
    expect(r.meanAbsCents).toBeCloseTo((2 * 5 + 1 * 40) / 3, 0);
    expect(r.lowestMidi).toBe(60);
    expect(r.highestMidi).toBe(60);
    expect(r.steadinessCents).toBeLessThan(1);
  });

  it('ignores brief scoops and slides when measuring range', () => {
    const s = new PitchSessionStats(null);
    let t = 0;
    for (; t < 0.1; t += DT) s.add(t, DT, midiToFreq(53), midiToFreq(53)); // 0.1 s scoop on F3
    for (; t < 1.1; t += DT) s.add(t, DT, midiToFreq(55), midiToFreq(55)); // held G3
    for (; t < 1.2; t += DT) s.add(t, DT, midiToFreq(67), midiToFreq(67)); // flick up to G4
    for (; t < 2.2; t += DT) s.add(t, DT, midiToFreq(64), midiToFreq(64)); // held E4
    const r = s.summary();
    expect(r.lowestMidi).toBe(55);
    expect(r.highestMidi).toBe(64);
  });

  it('uses the nearest note when there is no target', () => {
    const s = new PitchSessionStats(null);
    for (let t = 0; t < 1; t += DT) s.add(t, DT, midiToFreq(64.1), midiToFreq(64.1));
    expect(s.summary().withinTolerancePct).toBe(100);
  });

  it('reports nulls for a silent session', () => {
    const s = new PitchSessionStats(60);
    for (let t = 0; t < 2; t += DT) s.add(t, DT, null, null);
    const r = s.summary();
    expect(r.withinTolerancePct).toBeNull();
    expect(r.steadinessCents).toBeNull();
    expect(r.lowestMidi).toBeNull();
  });
});

describe('median', () => {
  it('takes the middle value, or the mean of the two middle values, without changing the input', () => {
    const xs = [5, 1, 3];
    expect(median(xs)).toBe(3);
    expect(xs).toEqual([5, 1, 3]);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
