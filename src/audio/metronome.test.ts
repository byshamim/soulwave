import { describe, expect, it } from 'vitest';
import { DEFAULT_METRONOME, TickClock, clampBpm, tapTempo } from './metronome';

const settings = (o: Partial<typeof DEFAULT_METRONOME> = {}) => ({ ...DEFAULT_METRONOME, ...o });

describe('TickClock', () => {
  it('schedules quarter notes exactly 60/bpm apart with no drift', () => {
    const c = new TickClock(10, settings({ bpm: 60 }));
    const ticks = c.ticksUntil(10 + 1000);
    expect(ticks).toHaveLength(1000);
    expect(ticks[999].time).toBeCloseTo(10 + 999, 9);
  });

  it('marks the downbeat of each bar and counts beats', () => {
    const c = new TickClock(0, settings({ bpm: 120, beatsPerBar: 3 }));
    const t = c.ticksUntil(3);
    expect(t.map((x) => x.beat)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(t.map((x) => x.level)).toEqual(['bar', 'beat', 'beat', 'bar', 'beat', 'beat']);
  });

  it('subdivides beats', () => {
    const c = new TickClock(0, settings({ bpm: 60, beatsPerBar: 2, subdivision: 2 }));
    const t = c.ticksUntil(2);
    expect(t.map((x) => x.time)).toEqual([0, 0.5, 1, 1.5]);
    expect(t.map((x) => x.level)).toEqual(['bar', 'sub', 'beat', 'sub']);
  });

  it('can turn the accent off', () => {
    const c = new TickClock(0, settings({ bpm: 60, accentFirstBeat: false }));
    expect(c.ticksUntil(1)[0].level).toBe('beat');
  });

  it('changes tempo from the next tick on', () => {
    const c = new TickClock(0, settings({ bpm: 60 }));
    c.ticksUntil(1.5); // ticks at 0, 1 — next is due at 2
    c.update(settings({ bpm: 120 }));
    expect(c.ticksUntil(3.1).map((x) => x.time)).toEqual([2, 2.5, 3]);
  });

  it('only returns each tick once across calls', () => {
    const c = new TickClock(0, settings({ bpm: 60 }));
    expect(c.ticksUntil(0.5)).toHaveLength(1);
    expect(c.ticksUntil(0.5)).toHaveLength(0);
    expect(c.ticksUntil(1.01)).toHaveLength(1);
  });
});

describe('tapTempo', () => {
  it('needs at least three taps', () => {
    expect(tapTempo([0, 500])).toBeNull();
  });
  it('computes BPM from the median interval', () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
    expect(tapTempo([0, 1000, 2010, 2990, 4000])).toBe(60);
  });
  it('ignores taps before a long pause', () => {
    expect(tapTempo([0, 300, 5000, 5750, 6500])).toBe(80);
  });
  it('clamps to the supported range', () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(400)).toBe(220);
  });
});
