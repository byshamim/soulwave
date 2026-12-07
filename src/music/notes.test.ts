import { describe, expect, it } from 'vitest';
import { centsFromTarget, freqToMidi, midiToFreq, midiToName, nearestString, readNote } from './notes';

describe('note math', () => {
  it('maps A4 = 440 Hz to MIDI 69', () => {
    expect(freqToMidi(440)).toBeCloseTo(69, 10);
    expect(midiToFreq(69)).toBeCloseTo(440, 10);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
  });

  it('names notes with octave numbers', () => {
    expect(midiToName(60).label).toBe('C4');
    expect(midiToName(61).label).toBe('C♯4');
    expect(midiToName(40).label).toBe('E2');
    expect(midiToName(59).label).toBe('B3');
  });

  it('reads cents deviation from the nearest note', () => {
    const r = readNote(midiToFreq(57.12));
    expect(r.name).toBe('A');
    expect(r.octave).toBe(3);
    expect(r.cents).toBeCloseTo(12, 6);
    expect(readNote(midiToFreq(56.6)).cents).toBeCloseTo(-40, 6);
  });

  it('supports alternative A4 references such as 432 Hz', () => {
    expect(readNote(432, 432).nearestMidi).toBe(69);
    expect(readNote(432, 432).cents).toBeCloseTo(0, 6);
    expect(readNote(432, 440).cents).toBeCloseTo(-31.77, 1);
  });

  it('computes signed cents from a target', () => {
    expect(centsFromTarget(midiToFreq(60.25), 60)).toBeCloseTo(25, 6);
    expect(centsFromTarget(midiToFreq(59), 60)).toBeCloseTo(-100, 6);
  });

  it('finds the nearest guitar string', () => {
    expect(nearestString(80).string.label).toBe('E2');
    expect(nearestString(80).cents).toBeLessThan(0);
    expect(nearestString(112).string.label).toBe('A2');
    expect(nearestString(250).string.label).toBe('B3');
    expect(nearestString(335).string.label).toBe('E4');
  });
});
