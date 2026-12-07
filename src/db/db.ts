// Local-first storage (IndexedDB via Dexie). Data never leaves the device.
// v1 = prototype (sessions, settings). v2 adds voice check-ins (vocal safety).
// v3 adds lesson attempts (Listen & Repeat results, one row per sung attempt).
// Later versions add the journey, plans, exercises, journal and recordings
// (see docs/ARCHITECTURE.md §4) via Dexie version upgrades.
import Dexie, { type Table } from 'dexie';

export type Mode = 'learn' | 'liberate' | 'create';
export type Activity = 'pitch' | 'tuner' | 'metronome' | 'listen-repeat';

/** The eight Soulwave modules (content is supplied separately; ids are stable). */
export type ModuleId =
  | 'morning-ritual'
  | 'voice-liberation'
  | 'vocal-academy'
  | 'theory-sight-reading'
  | 'ear-training-rhythm'
  | 'acoustic-guitar'
  | 'mantra-nada-yoga'
  | 'creative-studio';

export interface PracticeSession {
  id: string;
  startedAt: number; // epoch ms
  endedAt: number;
  durationSec: number;
  mode: Mode;
  /** Added in v0.2; older rows may lack it. */
  module?: ModuleId;
  activity: Activity;
  /** Summary numbers only — never raw audio. */
  metrics: Record<string, number | string | boolean | null | number[] | string[]>;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export type VoiceComfort = 'comfortable' | 'tired' | 'hoarse' | 'pain';

/** A self-report. Used only to pause or lighten vocal work — never to diagnose. */
export interface CheckIn {
  id: string;
  at: number; // epoch ms
  voiceComfort: VoiceComfort;
  /** Optional 1–5, used later by the adaptive engine. */
  energy?: number;
  note?: string;
}

/** One scored (or unscored) attempt in an interactive lesson. Measurements only — never audio. */
export interface LessonAttempt {
  id: string;
  at: number; // epoch ms
  /** Stable lesson id, e.g. "listen-repeat-note". */
  lessonId: string;
  module: ModuleId;
  /** Groups the attempts of one sitting; matches the PracticeSession id saved at the end. */
  sessionKey: string;
  instrument: 'piano' | 'guitar';
  targetMidi: number;
  a4: number;
  level: number;
  toleranceCents: number;
  passed: boolean;
  /** Primary feedback code (e.g. "flat", "octave", "on-target"). */
  feedback: string;
  issues: string[];
  medianCents: number | null;
  spreadCents: number | null;
  settleSec: number | null;
  voicedSec: number;
  octaveOffset: number;
  /** What the adaptive engine decided next (e.g. "repeat", "level-up"). */
  decision: string;
}

export const DB_NAME = 'soulwave';
/** Name used before the project was renamed; migrated once on first open. */
export const LEGACY_DB_NAME = 'inner-voice';

export class SoulwaveDB extends Dexie {
  sessions!: Table<PracticeSession, string>;
  settings!: Table<SettingRow, string>;
  checkIns!: Table<CheckIn, string>;
  attempts!: Table<LessonAttempt, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      sessions: 'id, startedAt, activity, mode',
      settings: 'key',
    });
    this.version(2).stores({
      sessions: 'id, startedAt, activity, mode, module',
      checkIns: 'id, at',
    });
    this.version(3).stores({
      attempts: 'id, at, lessonId, sessionKey, targetMidi',
    });
  }
}

let instance: SoulwaveDB | null = null;
let migration: Promise<void> | null = null;

export function db(): SoulwaveDB {
  if (!instance) {
    instance = new SoulwaveDB();
    migration = migrateLegacy(instance).then(
      () => undefined,
      () => undefined,
    );
  }
  return instance;
}

/** Resolves once any one-time legacy migration has finished. */
export async function ready(): Promise<SoulwaveDB> {
  const d = db();
  await migration;
  return d;
}

/**
 * Copies practice data from the pre-rename "inner-voice" database, once.
 * The legacy database is left untouched (nothing is deleted).
 */
export async function migrateLegacy(target: SoulwaveDB, legacyName = LEGACY_DB_NAME): Promise<number> {
  if (await target.settings.get('migratedFrom')) return 0;
  let copied = 0;
  if (await Dexie.exists(legacyName)) {
    const legacy = new Dexie(legacyName);
    legacy.version(1).stores({ sessions: 'id, startedAt, activity, mode', settings: 'key' });
    try {
      await legacy.open();
      const [sessions, settings] = await Promise.all([
        legacy.table<PracticeSession, string>('sessions').toArray(),
        legacy.table<SettingRow, string>('settings').toArray(),
      ]);
      await target.transaction('rw', target.sessions, target.settings, async () => {
        await target.sessions.bulkPut(sessions);
        for (const s of settings) if (!(await target.settings.get(s.key))) await target.settings.put(s);
      });
      copied = sessions.length;
    } finally {
      legacy.close();
    }
  }
  await target.settings.put({ key: 'migratedFrom', value: { name: legacyName, at: Date.now(), sessions: copied } });
  return copied;
}

/** For tests. */
export function setDatabaseForTests(d: SoulwaveDB): void {
  instance = d;
  migration = Promise.resolve();
}

/** Ask the browser not to evict our data (best effort; Safari honours it mainly for installed apps). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
