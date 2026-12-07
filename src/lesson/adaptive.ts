// Adaptive target selection for Listen & Repeat (single-note pitch matching).
// A transparent rule set, not a black box — every decision comes with a reason.
//
//  Levels tighten the pitch tolerance and widen the part of the comfortable
//  range that targets are drawn from:
//    L1 ±30¢, middle 50 %   L2 ±25¢, middle 75 %   L3 ±20¢, full range   L4 ±15¢, full range
//  • 3 passes in a row → next level.
//  • A miss → repeat the same note (the learner hears it again).
//  • 2 misses on one note → a different note closer to the middle of the range
//    (with a range hint if the missed note was near the edge).
//  • 4 misses in a row → back one level.
//  • "No voice" / "too short" attempts are not scored; the same note is offered again.
// These thresholds are engineering defaults to be tuned with real practice data;
// they are not a pedagogical curriculum.
import { midiToName } from '../music/notes';
import type { AttemptAnalysis } from './analysis';

export interface Level {
  toleranceCents: number;
  /** Fraction of the comfortable range (around its middle) used for targets. */
  zone: number;
}

export const LEVELS: Level[] = [
  { toleranceCents: 30, zone: 0.5 },
  { toleranceCents: 25, zone: 0.75 },
  { toleranceCents: 20, zone: 1 },
  { toleranceCents: 15, zone: 1 },
];

export const RULES = { passesToLevelUp: 3, missesBeforeNewNote: 2, missesToLevelDown: 4, maxLeap: 7 } as const;

export interface AdaptiveState {
  low: number;
  high: number;
  level: number;
  target: number;
  passStreak: number;
  missStreak: number;
  missesOnTarget: number;
  recent: number[];
}

export type DecisionKind = 'try-again' | 'repeat' | 'new-note' | 'closer-note' | 'level-up' | 'level-down';

export interface Decision {
  kind: DecisionKind;
  target: number;
  message: string;
  /** Set when a missed note sat near the edge of the comfortable range. */
  rangeHint?: string;
}

export const tolerance = (s: AdaptiveState) => LEVELS[s.level].toleranceCents;

export function clampRange(low: number, high: number): { low: number; high: number } {
  const lo = Math.round(Math.min(low, high));
  const hi = Math.round(Math.max(low, high));
  return hi - lo < 2 ? { low: lo, high: lo + 2 } : { low: lo, high: hi };
}

export function createAdaptive(low: number, high: number, level = 0, startTarget?: number): AdaptiveState {
  const r = clampRange(low, high);
  const lv = Math.max(0, Math.min(LEVELS.length - 1, level));
  const mid = Math.round((r.low + r.high) / 2);
  const target = startTarget !== undefined ? Math.max(r.low, Math.min(r.high, Math.round(startTarget))) : mid;
  return { ...r, level: lv, target, passStreak: 0, missStreak: 0, missesOnTarget: 0, recent: [target] };
}

/** Allowed target notes for a level (whole MIDI numbers). */
export function zoneNotes(s: Pick<AdaptiveState, 'low' | 'high'>, level: number): number[] {
  const center = (s.low + s.high) / 2;
  const half = ((s.high - s.low) / 2) * LEVELS[level].zone;
  const out: number[] = [];
  for (let m = Math.ceil(center - half); m <= Math.floor(center + half); m++) if (m >= s.low && m <= s.high) out.push(m);
  return out.length ? out : [Math.round(center)];
}

/** Is `midi` in the outer quarter of the comfortable range? */
export function nearEdge(s: Pick<AdaptiveState, 'low' | 'high'>, midi: number): boolean {
  const q = (s.high - s.low) / 4;
  return midi <= s.low + q || midi >= s.high - q;
}

function pickNew(s: AdaptiveState, level: number, rand: () => number, towardCenterFrom?: number): number {
  let pool = zoneNotes(s, level).filter((m) => !s.recent.slice(-2).includes(m) && Math.abs(m - s.target) <= RULES.maxLeap);
  if (towardCenterFrom !== undefined) {
    const center = (s.low + s.high) / 2;
    const closer = pool.filter((m) => Math.abs(m - center) < Math.abs(towardCenterFrom - center));
    if (closer.length) pool = closer;
  }
  if (!pool.length) pool = zoneNotes(s, level).filter((m) => m !== s.target);
  if (!pool.length) return s.target;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

const label = (m: number) => midiToName(m).label;

export function nextStep(s: AdaptiveState, a: AttemptAnalysis, rand: () => number = Math.random): { state: AdaptiveState; decision: Decision } {
  // Not scored: nothing (or too little) was heard.
  if (a.issues[0] === 'no-voice' || a.issues[0] === 'too-short') {
    return { state: s, decision: { kind: 'try-again', target: s.target, message: `Let's try ${label(s.target)} again.` } };
  }

  const withTarget = (st: AdaptiveState, target: number): AdaptiveState => ({ ...st, target, missesOnTarget: target === s.target ? st.missesOnTarget : 0, recent: [...st.recent, target].slice(-6) });

  if (a.passed) {
    const passStreak = s.passStreak + 1;
    if (passStreak >= RULES.passesToLevelUp && s.level < LEVELS.length - 1) {
      const level = s.level + 1;
      const target = pickNew(s, level, rand);
      return {
        state: withTarget({ ...s, level, passStreak: 0, missStreak: 0, missesOnTarget: 0 }, target),
        decision: { kind: 'level-up', target, message: `${RULES.passesToLevelUp} in a row! Level ${level + 1}: aim within ±${LEVELS[level].toleranceCents}¢. Next note: ${label(target)}.` },
      };
    }
    const target = pickNew(s, s.level, rand);
    return {
      state: withTarget({ ...s, passStreak, missStreak: 0, missesOnTarget: 0 }, target),
      decision: { kind: 'new-note', target, message: `Well matched. Next note: ${label(target)}.` },
    };
  }

  const missStreak = s.missStreak + 1;
  const missesOnTarget = s.missesOnTarget + 1;
  const edge = nearEdge(s, s.target);
  const rangeHint = edge ? `${label(s.target)} may sit near the edge of your comfortable range. Let's try a note closer to the middle.` : undefined;

  if (missStreak >= RULES.missesToLevelDown && s.level > 0) {
    const level = s.level - 1;
    const target = pickNew(s, level, rand, s.target);
    return {
      state: withTarget({ ...s, level, passStreak: 0, missStreak: 0, missesOnTarget: 0 }, target),
      decision: { kind: 'level-down', target, message: `Let's make it a little easier: aim within ±${LEVELS[level].toleranceCents}¢. Next note: ${label(target)}.`, rangeHint },
    };
  }
  if (missesOnTarget >= RULES.missesBeforeNewNote) {
    const target = pickNew(s, s.level, rand, s.target);
    return {
      state: withTarget({ ...s, passStreak: 0, missStreak, missesOnTarget: 0 }, target),
      decision: { kind: 'closer-note', target, message: `Let's try a different note and come back to ${label(s.target)} later. Next note: ${label(target)}.`, rangeHint },
    };
  }
  return {
    state: { ...s, passStreak: 0, missStreak, missesOnTarget },
    decision: { kind: 'repeat', target: s.target, message: `Listen to ${label(s.target)} again and try once more.` },
  };
}
