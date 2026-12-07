import { describe, expect, it } from 'vitest';
import { LEAK_GUARD_SEC, listenDelaySec, listenStep, startListen } from './listen';

/** Feeds 10 ms frames: `voicedUntil` seconds of voice after `from`, then silence. */
function run(opts: { from?: number; voicedUntil: number; untilSec?: number }) {
  let s = startListen(0);
  const from = opts.from ?? 0;
  for (let t = 0.01; t <= (opts.untilSec ?? 10); t += 0.01) {
    const r = listenStep(s, { t, dt: 0.01, freq: t >= from && t < opts.voicedUntil ? 220 : null });
    if (!r) continue;
    s = r.state;
    if (r.done) return t;
  }
  return null;
}

describe('when listening ends', () => {
  it('ends once 2.2 s of voice has been heard', () => {
    expect(run({ voicedUntil: 99 })).toBeCloseTo(2.2, 1);
  });

  it('ends 0.6 s after the voice stops, once at least 0.5 s was voiced', () => {
    expect(run({ voicedUntil: 1.0 })).toBeCloseTo(1.6, 1);
  });

  it('keeps listening through a short blip (< 0.5 s voiced) and gives up at 6 s', () => {
    expect(run({ from: 0.5, voicedUntil: 0.8 })).toBeCloseTo(6, 1);
  });

  it('ignores frames from before listening started', () => {
    expect(listenStep(startListen(5), { t: 4.9, dt: 0.01, freq: 220 })).toBeNull();
  });
});

describe('pause between reference and listening', () => {
  it('waits for the note to end, the room guard and the output latency', () => {
    expect(listenDelaySec(10, 9, 0.05)).toBeCloseTo(1 + LEAK_GUARD_SEC + 0.05);
  });
  it('caps an implausible output latency at 0.2 s and treats a missing one as 0', () => {
    expect(listenDelaySec(10, 10, 3)).toBeCloseTo(LEAK_GUARD_SEC + 0.2);
    expect(listenDelaySec(10, 10, undefined)).toBeCloseTo(LEAK_GUARD_SEC);
  });
  it('never waits a negative time', () => {
    expect(listenDelaySec(1, 50, 0)).toBeCloseTo(LEAK_GUARD_SEC);
  });
});
