import { describe, expect, it } from 'vitest';
import { lessonSessionRow } from './sessionRow';

const input = {
  key: 'K', startedAt: 1_000, now: 61_000,
  counts: { attempts: 3, scored: 2, passed: 1 },
  levelIndex: 2, toleranceCents: 20, absErrors: [10, 20],
  instrument: 'guitar' as const, low: 57, high: 69, a4: 440, source: 'test' as const,
};

describe('lesson log row', () => {
  it('records counts, 1-based level, mean error and duration under the session key', () => {
    const r = lessonSessionRow(input);
    expect(r.id).toBe('K');
    expect(r.activity).toBe('listen-repeat');
    expect(r.durationSec).toBe(60);
    expect(r.metrics).toMatchObject({ attempts: 3, scored: 2, passed: 1, level: 3, toleranceCents: 20, meanAbsCents: 15, instrument: 'guitar', lowMidi: 57, highMidi: 69 });
  });

  it('has no mean error when nothing was scored', () => {
    expect(lessonSessionRow({ ...input, absErrors: [] }).metrics.meanAbsCents).toBeNull();
  });
});
