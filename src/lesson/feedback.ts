// Teacher-like feedback for one Listen & Repeat attempt.
// Every sentence is tied to a measurement in AttemptAnalysis. The wording
// never guesses at tension, emotions or health, and never mentions humming
// or any other vocal exercise as a "fix" (vocal pauses are handled elsewhere).
import { midiToName } from '../music/notes';
import type { AttemptAnalysis, Issue } from './analysis';

export interface Feedback {
  tone: 'success' | 'adjust' | 'retry';
  headline: string;
  detail: string;
  /** One extra, optional suggestion. */
  tip?: string;
  /** The measurements the message is based on, shown to the learner. */
  evidence: string[];
  /** The issue the message addresses (for storage/analytics). */
  primary: Issue | 'on-target';
}

const c = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(Math.round(x))}¢`;
const semis = (cents: number) => {
  const n = Math.round(Math.abs(cents) / 100);
  return `${n} semitone${n === 1 ? '' : 's'}`;
};

function evidence(a: AttemptAnalysis): string[] {
  const e: string[] = [];
  if (a.octaveOffset) {
    const sung = midiToName(a.targetMidi + 12 * a.octaveOffset).label;
    e.push(`sang ${Math.abs(a.octaveOffset)} octave${Math.abs(a.octaveOffset) > 1 ? 's' : ''} ${a.octaveOffset > 0 ? 'higher' : 'lower'}`);
    if (a.medianCents !== null) e.push(`pitch ${c(a.medianCents)} from ${sung}`);
  } else {
    if (a.medianCents !== null) e.push(`pitch ${c(a.medianCents)} from target`);
    if (a.settleSec !== null) e.push(`on target after ${a.settleSec.toFixed(1)} s`);
  }
  if (a.spreadCents !== null) e.push(`steadiness ±${Math.round(a.spreadCents)}¢`);
  if (a.voicedSec > 0) e.push(`heard ${a.voicedSec.toFixed(1)} s`);
  return e;
}

/** A short suggestion for a secondary issue (used as `tip`). */
function tipFor(issue: Issue, a: AttemptAnalysis): string | undefined {
  switch (issue) {
    case 'scoop':
      return (a.attackCents ?? 0) < 0
        ? 'You started below the note and slid up into it. Try to hear the note in your head first, then begin right on it.'
        : 'You started above the note and came down into it. Try to hear the note first, then begin right on it.';
    case 'drift-flat':
      return `The note sank by about ${Math.abs(Math.round(a.driftCents ?? 0))}¢ towards the end. Keep it level to the finish — a shorter note is fine.`;
    case 'drift-sharp':
      return `The note rose by about ${Math.round(a.driftCents ?? 0)}¢ towards the end. Keep it level to the finish — a shorter note is fine.`;
    case 'unsteady':
      return `The pitch moved around quite a lot (±${Math.round(a.spreadCents ?? 0)}¢). Try a softer, simpler note on "oo" and keep it level.`;
    case 'late-settle':
      return a.settleSec === null
        ? 'The pitch was close on average but never stayed in the target zone for long. Aim for one clear, level note.'
        : `It took ${a.settleSec.toFixed(1)} s to settle on the note. Try to land on it sooner.`;
    default:
      return undefined;
  }
}

export function feedbackFor(a: AttemptAnalysis): Feedback {
  const target = midiToName(a.targetMidi).label;
  const ev = evidence(a);
  const [first, ...rest] = a.issues;
  const secondary = rest.find((i) => ['scoop', 'drift-flat', 'drift-sharp', 'unsteady', 'late-settle'].includes(i));

  if (first === 'no-voice')
    return {
      tone: 'retry',
      primary: 'no-voice',
      headline: "I didn't hear a sung note",
      detail: 'Sing a little louder or move a bit closer to the microphone, and hold the note for about two seconds.',
      evidence: ev,
    };
  if (first === 'too-short')
    return {
      tone: 'retry',
      primary: 'too-short',
      headline: 'That note was too short to judge',
      detail: `I heard only ${a.voicedSec.toFixed(1)} s. Hold the note steadily for about two seconds.`,
      evidence: ev,
    };
  if (first === 'octave') {
    const dir = a.octaveOffset > 0 ? 'higher' : 'lower';
    const opp = a.octaveOffset > 0 ? 'lower' : 'higher';
    return {
      tone: 'adjust',
      primary: 'octave',
      headline: `Right note, one octave ${dir}`,
      detail: `You matched ${target}'s note name an octave ${dir} — your ear found it. This time, try the ${opp} version at the same height as the reference.`,
      evidence: ev,
    };
  }

  const med = a.medianCents ?? 0;
  if (first === 'wrong-note') {
    const dir = med < 0 ? 'below' : 'above';
    return {
      tone: 'retry',
      primary: 'wrong-note',
      headline: `About ${semis(med)} ${dir} the target`,
      detail: `Listen to ${target} once more and imagine the note before you sing. ${med < 0 ? 'Aim higher' : 'Aim lower'} than last time.`,
      evidence: ev,
    };
  }
  if (first === 'flat' || first === 'sharp') {
    const flat = first === 'flat';
    const big = Math.abs(med) >= 50;
    return {
      tone: 'adjust',
      primary: first,
      headline: `${big ? 'Noticeably' : 'Slightly'} ${flat ? 'flat' : 'sharp'} (${c(med)})`,
      detail: big
        ? `Your note was about ${flat ? 'a quarter to half a semitone low' : 'a quarter to half a semitone high'}. Listen again and let the note ${flat ? 'lift' : 'settle down'} a little.`
        : `Your note is slightly ${flat ? 'flat' : 'sharp'}. Listen again and gently aim a little ${flat ? 'higher' : 'lower'}.`,
      tip: secondary ? tipFor(secondary, a) : undefined,
      evidence: ev,
    };
  }

  // Pitch within tolerance.
  if (first === 'unsteady' && !a.passed)
    return {
      tone: 'adjust',
      primary: 'unsteady',
      headline: 'Close on average, but not steady',
      detail: tipFor('unsteady', a)!,
      evidence: ev,
    };

  const tipIssue = first ?? undefined;
  // Matched, but close to the edge of the tolerance band: say which way to lean.
  const edge = Math.abs(med) >= 0.6 * a.toleranceCents;
  const lean = med < 0 ? 'a little flat' : 'a little sharp';
  return {
    tone: 'success',
    primary: 'on-target',
    headline: edge ? `On the note, ${lean} (${c(med)})` : `On the note (${c(med)})`,
    detail: edge
      ? `That counts as matched at this level. Next time aim a touch ${med < 0 ? 'higher' : 'lower'}.`
      : tipIssue
        ? 'Your pitch matched the reference.'
        : 'Your pitch matched the reference and stayed steady.',
    tip: tipIssue ? tipFor(tipIssue, a) : undefined,
    evidence: ev,
  };
}
