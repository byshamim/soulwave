import { describe, expect, it } from 'vitest';
import { FrameAnalyzer, VOICE_PROFILE } from '../audio/pitch/detector';
import { PitchTracker } from '../audio/pitch/tracker';
import { rng, room, sungNote, type SungNoteOptions } from '../test/signals';
import { BANNED_FEEDBACK } from '../test/banned';
import { analyzeAttempt, type PitchSample } from './analysis';
import { feedbackFor } from './feedback';
import { createAdaptive, LEVELS, nearEdge, nextStep, zoneNotes, type AdaptiveState } from './adaptive';

const SR = 48000;

/** Run the real frame pipeline (detector + tracker) over a signal, as the app does. */
function capture(signal: Float32Array): PitchSample[] {
  const an = new FrameAnalyzer(VOICE_PROFILE);
  const tr = new PitchTracker();
  const out: PitchSample[] = [];
  const { windowSize: W, hopSize: H } = VOICE_PROFILE;
  for (let end = W; end <= signal.length; end += H) {
    const frame = an.analyze(signal.subarray(end - W, end), SR);
    out.push({ t: end / SR, freq: tr.push(frame).rawFreq });
  }
  return out;
}

const sing = (o: Omit<SungNoteOptions, 'midi'> & { midi?: number }, target = 57, tol = 30) =>
  analyzeAttempt(capture(sungNote(SR, { midi: target, ...o })), target, 440, tol);

describe('attempt analysis (through the real detector)', () => {
  it('measures a steady note within ±3 cents of the truth, with vibrato', () => {
    for (const truth of [-40, -12, 0, 8, 25]) {
      const a = sing({ cents: truth, vibratoCents: 18 });
      expect(a.medianCents!).toBeGreaterThan(truth - 3);
      expect(a.medianCents!).toBeLessThan(truth + 3);
      expect(a.octaveOffset).toBe(0);
    }
  });

  it('passes an accurate, steady note', () => {
    const a = sing({ cents: 6, vibratoCents: 15 });
    expect(a.passed).toBe(true);
    expect(a.issues).toEqual([]);
    expect(a.settleSec!).toBeLessThan(0.3);
  });

  it('flags slightly flat and sharp notes', () => {
    expect(sing({ cents: -42 }).issues[0]).toBe('flat');
    expect(sing({ cents: 45 }).issues[0]).toBe('sharp');
    expect(sing({ cents: -42 }).passed).toBe(false);
  });

  it('recognises a wrong note and an octave error', () => {
    const wrong = sing({ midi: 55 }); // 2 semitones low
    expect(wrong.issues[0]).toBe('wrong-note');
    expect(Math.round(wrong.medianCents! / 100)).toBe(-2);
    const octave = sing({ midi: 69 }, 57); // A4 for an A3 target
    expect(octave.issues[0]).toBe('octave');
    expect(octave.octaveOffset).toBe(1);
    expect(Math.abs(octave.medianCents!)).toBeLessThan(5);
    expect(octave.passed).toBe(false);
  });

  it('detects a scoop into the note without failing an otherwise good note', () => {
    const a = sing({ scoopCents: -180, scoopSec: 0.2 });
    expect(a.issues).toContain('scoop');
    expect(a.attackCents!).toBeLessThan(-60);
    expect(a.passed).toBe(true);
  });

  it('does not treat normal vibrato as failing to settle', () => {
    const a = sing({ cents: -22, vibratoCents: 20 }, 57, 30);
    expect(a.passed).toBe(true);
    expect(a.issues).not.toContain('late-settle');
    expect(a.settleSec!).toBeLessThan(0.4);
    const f = feedbackFor(a);
    expect(f.headline).toMatch(/On the note, a little flat/);
    expect(f.detail).toMatch(/aim a touch higher/);
  });

  it('detects drift and an unsteady note', () => {
    expect(sing({ durationSec: 2.5, driftCents: -60 }).issues).toContain('drift-flat');
    const u = sing({ wobbleCents: 60, seed: 4 });
    expect(u.spreadCents!).toBeGreaterThan(35);
    expect(u.issues).toContain('unsteady');
    expect(u.passed).toBe(false);
  });

  it('reports no voice for silence/noise and too-short for a blip', () => {
    const silent = analyzeAttempt(capture(new Float32Array(SR * 2)), 57, 440, 30);
    expect(silent.issues).toEqual(['no-voice']);
    const noisy = analyzeAttempt(
      capture(Float32Array.from({ length: SR * 2 }, (_, i) => 0.05 * Math.sin(i * 12.9898) * Math.cos(i * 78.233))),
      57, 440, 30,
    );
    expect(noisy.passed).toBe(false);
    expect(sing({ durationSec: 0.3 }).issues).toEqual(['too-short']);
  });

  it('measures onset time from the start of listening', () => {
    const a = sing({ leadSec: 0.8 });
    expect(a.onsetSec!).toBeGreaterThan(0.7);
    expect(a.onsetSec!).toBeLessThan(1.0);
  });
});

describe('robustness (synthetic room conditions)', () => {
  it('stays within ±5 cents with background noise at ~20 dB SNR', () => {
    for (const truth of [-25, 0, 15]) {
      const sig = sungNote(SR, { midi: 60, cents: truth, vibratoCents: 15, noise: 0.03, seed: 3 });
      const a = analyzeAttempt(capture(sig), 60, 440, 30);
      expect(Math.abs(a.medianCents! - truth)).toBeLessThan(5);
    }
  });

  it('stays within ±5 cents in a reverberant room', () => {
    for (const midi of [55, 62, 69]) {
      const a = analyzeAttempt(capture(room(sungNote(SR, { midi, cents: 10, vibratoCents: 15 }))), midi, 440, 30);
      expect(Math.abs(a.medianCents! - 10)).toBeLessThan(5);
    }
  });

  it('works across a typical adult singing range (G2–C6)', () => {
    for (const midi of [43, 48, 55, 64, 72, 79, 84]) {
      const a = analyzeAttempt(capture(sungNote(SR, { midi, cents: -12, vibratoCents: 15 })), midi, 440, 30);
      expect(Math.abs(a.medianCents! + 12), `midi ${midi}`).toBeLessThan(4);
    }
  });
});

describe('teacher feedback', () => {
  it('gives actionable, measured messages', () => {
    const flat = feedbackFor(sing({ cents: -28 }, 57, 20));
    expect(flat.headline).toMatch(/Slightly flat \(−2\d¢\)/);
    expect(flat.detail).toMatch(/aim a little higher/);
    expect(flat.evidence.join(' ')).toMatch(/pitch −2\d¢ from target/);

    const sharp = feedbackFor(sing({ cents: 70 }, 57, 20));
    expect(sharp.headline).toMatch(/Noticeably sharp/);

    const wrong = feedbackFor(sing({ midi: 54 }));
    expect(wrong.headline).toBe('About 3 semitones below the target');

    const oct = feedbackFor(sing({ midi: 45 }, 57));
    expect(oct.headline).toBe('Right note, one octave lower');
    expect(oct.evidence.join(', ')).toMatch(/sang 1 octave lower, pitch [−+±]\d¢ from A2/);
    expect(oct.evidence.join(' ')).not.toMatch(/on target/);

    const scoop = feedbackFor(sing({ scoopCents: -180, scoopSec: 0.2 }));
    expect(scoop.tone).toBe('success');
    expect(scoop.tip).toMatch(/started below the note/);

    const none = feedbackFor(analyzeAttempt([], 57, 440, 30));
    expect(none.headline).toMatch(/didn't hear/);
  });

  it('never suggests humming or comments on tension, emotion or health', () => {
    const cases = [
      sing({ cents: -28 }), sing({ cents: 60 }), sing({ midi: 50 }), sing({ midi: 69 }),
      sing({ scoopCents: -150 }), sing({ wobbleCents: 60, seed: 4 }), sing({ durationSec: 2.5, driftCents: -60 }), sing({ durationSec: 0.3 }),
    ];
    for (const a of cases) {
      const f = feedbackFor(a);
      const text = [f.headline, f.detail, f.tip ?? ''].join(' ').toLowerCase();
      expect(text).not.toMatch(BANNED_FEEDBACK);
    }
  });

  it('banned-word pattern catches hum, hums, humming, hummed but not human', () => {
    for (const w of ['hum', 'try to hum it', 'hums', 'humming', 'hummed']) expect(w).toMatch(BANNED_FEEDBACK);
    for (const w of ['human', 'a human voice', 'humble']) expect(w).not.toMatch(BANNED_FEEDBACK);
  });
});

describe('adaptive targets', () => {
  const pass = sing({ cents: 3 }, 57, 30);
  const miss = sing({ cents: -60 }, 57, 30);
  const silent = analyzeAttempt([], 57, 440, 30);
  const seq = (s: AdaptiveState, results: typeof pass[], seed = 1) => {
    const r = rng(seed);
    const out = [];
    for (const a of results) {
      const step = nextStep(s, a, r);
      s = step.state;
      out.push(step.decision);
    }
    return { s, out };
  };

  it('starts in the middle of the comfortable range and keeps targets inside the level zone', () => {
    const s = createAdaptive(53, 69);
    expect(s.target).toBe(61);
    expect(zoneNotes(s, 0)).toEqual([57, 58, 59, 60, 61, 62, 63, 64, 65]);
    const { out } = seq(s, [pass, pass]);
    for (const d of out) expect(zoneNotes(s, 0)).toContain(d.target);
  });

  it('levels up after three passes in a row and tightens the tolerance', () => {
    const { s, out } = seq(createAdaptive(53, 69), [pass, pass, pass]);
    expect(out.map((d) => d.kind)).toEqual(['new-note', 'new-note', 'level-up']);
    expect(s.level).toBe(1);
    expect(LEVELS[s.level].toleranceCents).toBe(25);
  });

  it('repeats a missed note once, then offers a note closer to the middle', () => {
    const start = createAdaptive(53, 69, 2, 68); // near the top edge
    const { out } = seq(start, [miss, miss]);
    expect(out[0].kind).toBe('repeat');
    expect(out[0].target).toBe(68);
    expect(out[1].kind).toBe('closer-note');
    expect(Math.abs(out[1].target - 61)).toBeLessThan(Math.abs(68 - 61));
    expect(out[1].rangeHint).toMatch(/edge of your comfortable range/);
    expect(nearEdge(start, 68)).toBe(true);
  });

  it('steps back a level after four misses in a row', () => {
    const { s, out } = seq(createAdaptive(53, 69, 2), [miss, miss, miss, miss]);
    expect(out[3].kind).toBe('level-down');
    expect(s.level).toBe(1);
  });

  it('does not score attempts where nothing was heard', () => {
    const s0 = createAdaptive(53, 69);
    const { s, out } = seq(s0, [silent, silent]);
    expect(out.every((d) => d.kind === 'try-again')).toBe(true);
    expect(s).toEqual(s0);
  });

  it('never leaves the comfortable range', () => {
    let s = createAdaptive(55, 64, 3);
    const r = rng(42);
    for (let i = 0; i < 200; i++) {
      s = nextStep(s, r() < 0.6 ? pass : miss, r).state;
      expect(s.target).toBeGreaterThanOrEqual(55);
      expect(s.target).toBeLessThanOrEqual(64);
    }
  });
});
