import { describe, expect, it } from 'vitest';
import type { Activity, CheckIn, VoiceComfort } from '../db/db';
import { canStart, isVocalActivity, NON_VOCAL, PERSISTENT_REPORT_DAYS, vocalSafety } from './vocalSafety';

const day = (d: number, h = 9) => new Date(2026, 11, d, h).getTime();
let n = 0;
const c = (voiceComfort: VoiceComfort, at: number): CheckIn => ({ id: String(n++), at, voiceComfort });

describe('vocal safety gate', () => {
  it('allows everything when there is no check-in', () => {
    const s = vocalSafety([]);
    expect(s.vocalPaused).toBe(false);
    expect(canStart('pitch', s)).toBe(true);
  });

  it('pauses vocal exercises when hoarseness is reported', () => {
    const s = vocalSafety([c('comfortable', day(1)), c('hoarse', day(2))]);
    expect(s.vocalPaused).toBe(true);
    expect(s.reason).toBe('hoarse');
    expect(canStart('pitch', s)).toBe(false);
    expect(canStart('listen-repeat', s)).toBe(false);
  });

  it('pauses vocal exercises when pain is reported', () => {
    const s = vocalSafety([c('pain', day(3))]);
    expect(s.vocalPaused).toBe(true);
    expect(s.reason).toBe('pain');
  });

  it('keeps non-vocal practice available during a pause', () => {
    const s = vocalSafety([c('pain', day(3))]);
    expect(canStart('tuner', s)).toBe(true);
    expect(canStart('metronome', s)).toBe(true);
  });

  it('does not lift the pause by itself as time passes', () => {
    // Only check-ins matter, never the clock: an old pain report still pauses.
    const s = vocalSafety([c('pain', day(1))]);
    expect(s.vocalPaused).toBe(true);
  });

  it('lifts the pause only when a newer check-in reports a comfortable or tired voice', () => {
    expect(vocalSafety([c('hoarse', day(1)), c('comfortable', day(2))]).vocalPaused).toBe(false);
    const tired = vocalSafety([c('pain', day(1)), c('tired', day(2))]);
    expect(tired.vocalPaused).toBe(false);
    expect(tired.lightDay).toBe(true);
  });

  it('is order-independent', () => {
    const s = vocalSafety([c('hoarse', day(5)), c('comfortable', day(4))]);
    expect(s.vocalPaused).toBe(true);
  });

  it('reports pain as the reason if pain occurred anywhere in the current run', () => {
    const s = vocalSafety([c('comfortable', day(1)), c('pain', day(2)), c('hoarse', day(3))]);
    expect(s.reason).toBe('pain');
    expect(s.daysReported).toBe(2);
  });

  it('emphasises professional advice when reports persist', () => {
    const start = 1;
    const run = Array.from({ length: PERSISTENT_REPORT_DAYS }, (_, i) => c('hoarse', day(start + i)));
    expect(vocalSafety(run).seekProfessional).toBe(true);
    expect(vocalSafety(run.slice(0, PERSISTENT_REPORT_DAYS - 1)).seekProfessional).toBe(false);
  });

  it('a comfortable report breaks the run', () => {
    const s = vocalSafety([c('hoarse', day(1)), c('comfortable', day(2)), c('hoarse', day(3))]);
    expect(s.daysReported).toBe(1);
  });
});

describe('vocal by default', () => {
  it('gates an activity that is not explicitly listed as non-vocal', () => {
    const paused = vocalSafety([c('pain', day(3))]);
    expect(isVocalActivity('new-activity' as Activity)).toBe(true);
    expect(canStart('new-activity' as Activity, paused)).toBe(false);
    expect(NON_VOCAL).toEqual(['tuner', 'metronome']);
  });
});
