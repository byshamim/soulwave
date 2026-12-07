// The practice-log row for a Listen & Repeat lesson. Written after every attempt (same id),
// so closing the app mid-lesson keeps what was done.
import type { InputSource } from '../audio/engine';
import type { InstrumentId } from '../audio/instruments/synth';
import type { PracticeSession } from '../db/db';

export const LESSON_ID = 'listen-repeat-note';

export interface LessonRowInput {
  key: string;
  startedAt: number;
  now: number;
  counts: { attempts: number; scored: number; passed: number };
  /** 0-based level index after the latest decision. */
  levelIndex: number;
  toleranceCents: number;
  absErrors: number[];
  instrument: InstrumentId;
  low: number;
  high: number;
  a4: number;
  source: InputSource;
}

export function lessonSessionRow(i: LessonRowInput): PracticeSession {
  return {
    id: i.key,
    startedAt: i.startedAt,
    endedAt: i.now,
    durationSec: (i.now - i.startedAt) / 1000,
    mode: 'learn',
    module: 'vocal-academy',
    activity: 'listen-repeat',
    metrics: {
      lessonId: LESSON_ID,
      ...i.counts,
      level: i.levelIndex + 1,
      toleranceCents: i.toleranceCents,
      meanAbsCents: i.absErrors.length ? i.absErrors.reduce((a, b) => a + b, 0) / i.absErrors.length : null,
      instrument: i.instrument,
      lowMidi: i.low,
      highMidi: i.high,
      a4: i.a4,
      source: i.source,
    },
  };
}
