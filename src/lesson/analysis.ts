// Analysis of one sung response in a Listen & Repeat trial.
// Pure: takes the pitch frames captured while the student sang and the target,
// returns measurements. Everything reported here is measured from the audio —
// no inferences about tension, emotion or vocal health.
import { freqToMidi } from '../music/notes';
import { median } from '../audio/pitch/stats';

export interface PitchSample {
  /** Seconds (any clock, increasing). */
  t: number;
  /** Accepted pitch of this frame in Hz, or null if unvoiced/unreliable. */
  freq: number | null;
}

export type Issue =
  | 'no-voice' // nothing pitched was heard
  | 'too-short' // a note was heard, but too briefly to judge
  | 'octave' // right note name, one or two octaves away
  | 'wrong-note' // ≥ 1 semitone away
  | 'flat'
  | 'sharp'
  | 'scoop' // started well below/above and slid onto the pitch
  | 'unsteady' // large spread around the sung pitch
  | 'drift-flat' // sank during the note
  | 'drift-sharp'
  | 'late-settle'; // took long to reach the target zone

export interface AttemptAnalysis {
  targetMidi: number;
  toleranceCents: number;
  /** Seconds of accepted pitch after onset. */
  voicedSec: number;
  /** Time from the start of listening to the onset of the note, seconds. */
  onsetSec: number | null;
  /** Median deviation from the target over the sustained part (after octave correction), cents. */
  medianCents: number | null;
  /** Whole octaves between sung note and target (0 = same octave). */
  octaveOffset: number;
  /** Robust spread (1.4826 × MAD) of the sustained part, cents. */
  spreadCents: number | null;
  /** Median of the first 120 ms after onset minus the sustained median, cents. */
  attackCents: number | null;
  /** Late third minus early third of the sustain, cents. */
  driftCents: number | null;
  /** Time after onset until the pitch stayed in the tolerance zone for 200 ms, seconds (null = never). */
  settleSec: number | null;
  /** Percentage of sustained frames within tolerance. */
  withinPct: number | null;
  /** Sung pitch over time, cents from target (after octave correction), for drawing. */
  trace: { t: number; cents: number }[];
  passed: boolean;
  /** Most important problem first. Empty when passed with nothing to note. */
  issues: Issue[];
}

export const ANALYSIS = {
  /** Consecutive voiced frames needed to call it a note onset. */
  onsetFrames: 3,
  /** Ignored at the start of the note when judging the sustained pitch, seconds. */
  attackSec: 0.25,
  /** Minimum voiced time to judge an attempt, seconds. */
  minVoicedSec: 0.5,
  scoopCents: 60,
  driftCents: 30,
  unsteadyCents: 35,
  lateSettleSec: 0.6,
} as const;

export function analyzeAttempt(samples: PitchSample[], targetMidi: number, a4: number, toleranceCents: number): AttemptAnalysis {
  const base: AttemptAnalysis = {
    targetMidi,
    toleranceCents,
    voicedSec: 0,
    onsetSec: null,
    medianCents: null,
    octaveOffset: 0,
    spreadCents: null,
    attackCents: null,
    driftCents: null,
    settleSec: null,
    withinPct: null,
    trace: [],
    passed: false,
    issues: [],
  };
  if (samples.length < 2) return { ...base, issues: ['no-voice'] };
  const t0 = samples[0].t;
  const dt = (samples[samples.length - 1].t - t0) / (samples.length - 1) || 0.02;

  // Onset: first run of `onsetFrames` voiced frames.
  let onset = -1;
  for (let i = 0, run = 0; i < samples.length; i++) {
    run = samples[i].freq ? run + 1 : 0;
    if (run >= ANALYSIS.onsetFrames) {
      onset = i - run + 1;
      break;
    }
  }
  if (onset < 0) return { ...base, issues: ['no-voice'] };

  const voiced = samples.slice(onset).filter((s) => s.freq !== null) as { t: number; freq: number }[];
  const raw = voiced.map((s) => ({ t: s.t, cents: (freqToMidi(s.freq, a4) - targetMidi) * 100 }));
  const voicedSec = voiced.length * dt;
  const onsetT = samples[onset].t;
  const result: AttemptAnalysis = { ...base, voicedSec, onsetSec: onsetT - t0 };
  if (voicedSec < ANALYSIS.minVoicedSec) return { ...result, issues: ['too-short'] };

  const sustain = raw.filter((p) => p.t >= onsetT + ANALYSIS.attackSec);
  const body = sustain.length >= 5 ? sustain : raw;
  const rawMedian = median(body.map((p) => p.cents));

  // Octave check: same pitch class, whole octaves away (±60 cents of an octave).
  const oct = Math.round(rawMedian / 1200);
  const octaveOffset = oct !== 0 && Math.abs(rawMedian - oct * 1200) <= 60 ? oct : 0;
  const shift = octaveOffset * 1200;
  const trace = raw.map((p) => ({ t: p.t - t0, cents: p.cents - shift }));
  const bodyC = body.map((p) => p.cents - shift);
  const med = rawMedian - shift;
  const spread = 1.4826 * median(bodyC.map((c) => Math.abs(c - med)));

  const attack = raw.filter((p) => p.t < onsetT + 0.12).map((p) => p.cents - shift);
  const attackCents = attack.length ? median(attack) - med : null;

  let driftCents: number | null = null;
  if (bodyC.length >= 9) {
    const third = Math.floor(bodyC.length / 3);
    driftCents = median(bodyC.slice(-third)) - median(bodyC.slice(0, third));
  }

  // Settling: first time the pitch stays within tolerance for 200 ms. Judged on a
  // ~190 ms moving average so that normal vibrato (4.5–7 Hz) does not count as "unsettled".
  const need = Math.max(2, Math.round(0.2 / dt));
  const win = Math.max(1, Math.round(0.19 / dt));
  const smooth = trace.map((_, i) => {
    const seg = trace.slice(Math.max(0, i - win + 1), i + 1);
    return seg.reduce((acc, p) => acc + p.cents, 0) / seg.length;
  });
  let settleSec: number | null = null;
  for (let i = 0, run = 0; i < trace.length; i++) {
    run = Math.abs(smooth[i]) <= toleranceCents ? run + 1 : 0;
    if (run >= need) {
      settleSec = Math.max(0, trace[i - run + 1].t - (onsetT - t0));
      break;
    }
  }
  const withinPct = (100 * bodyC.filter((c) => Math.abs(c) <= toleranceCents).length) / bodyC.length;

  const issues: Issue[] = [];
  const abs = Math.abs(med);
  if (octaveOffset !== 0) issues.push('octave');
  if (abs >= 100) issues.push('wrong-note');
  else if (abs > toleranceCents) issues.push(med < 0 ? 'flat' : 'sharp');
  if (attackCents !== null && Math.abs(attackCents) >= ANALYSIS.scoopCents) issues.push('scoop');
  if (spread > ANALYSIS.unsteadyCents) issues.push('unsteady');
  if (driftCents !== null && Math.abs(driftCents) >= ANALYSIS.driftCents) issues.push(driftCents < 0 ? 'drift-flat' : 'drift-sharp');
  if (abs <= toleranceCents && (settleSec === null || settleSec > ANALYSIS.lateSettleSec)) issues.push('late-settle');

  const passed = octaveOffset === 0 && abs <= toleranceCents && spread <= ANALYSIS.unsteadyCents;
  return {
    ...result,
    medianCents: med,
    octaveOffset,
    spreadCents: spread,
    attackCents,
    driftCents,
    settleSec,
    withinPct,
    trace,
    passed,
    issues,
  };
}
