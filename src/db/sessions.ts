import { ready, type CheckIn, type LessonAttempt, type PracticeSession, type SettingRow } from './db';
import { BPM_MAX, BPM_MIN } from '../audio/metronome';
import { LEVELS } from '../lesson/adaptive';

export const MIN_SESSION_SEC = 3;

/** Saves a log entry. Saving again with the same `id` replaces it (lessons checkpoint after each attempt). */
export async function saveSession(s: Omit<PracticeSession, 'id'> & { id?: string }): Promise<PracticeSession | null> {
  if (s.durationSec < MIN_SESSION_SEC) return null;
  const row: PracticeSession = { ...s, id: s.id ?? crypto.randomUUID() };
  await (await ready()).sessions.put(row);
  return row;
}

/** Total number of log entries (the Log lists only the newest 500). */
export async function countSessions(): Promise<number> {
  return (await ready()).sessions.count();
}

export async function listSessions(limit = 200): Promise<PracticeSession[]> {
  return (await ready()).sessions.orderBy('startedAt').reverse().limit(limit).toArray();
}

/** Deletes a log entry and, for lessons, the attempts recorded during it. */
export async function deleteSession(id: string): Promise<void> {
  const d = await ready();
  await d.transaction('rw', d.sessions, d.attempts, async () => {
    await d.sessions.delete(id);
    await d.attempts.where('sessionKey').equals(id).delete();
  });
}

export async function clearSessions(): Promise<void> {
  const d = await ready();
  await d.transaction('rw', d.sessions, d.attempts, async () => {
    await d.sessions.clear();
    await d.attempts.clear();
  });
}

export async function addCheckIn(c: Omit<CheckIn, 'id' | 'at'> & { at?: number }): Promise<CheckIn> {
  const row: CheckIn = { ...c, id: crypto.randomUUID(), at: c.at ?? Date.now() };
  await (await ready()).checkIns.add(row);
  return row;
}

/** Most recent first. */
export async function listCheckIns(limit = 200): Promise<CheckIn[]> {
  return (await ready()).checkIns.orderBy('at').reverse().limit(limit).toArray();
}

export async function addAttempt(a: Omit<LessonAttempt, 'id' | 'at'> & { at?: number }): Promise<LessonAttempt> {
  const row: LessonAttempt = { ...a, id: crypto.randomUUID(), at: a.at ?? Date.now() };
  await (await ready()).attempts.add(row);
  return row;
}

/** Most recent first. */
export async function listAttempts(lessonId?: string, limit = 500): Promise<LessonAttempt[]> {
  const d = await ready();
  const rows = lessonId ? await d.attempts.where('lessonId').equals(lessonId).toArray() : await d.attempts.toArray();
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

/** Local calendar day key, e.g. "2026-12-05". */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Practice minutes per local day for the last `days` days (oldest first). */
export function minutesPerDay(sessions: PracticeSession[], days: number, now = Date.now()): { day: string; minutes: number }[] {
  const totals = new Map<string, number>();
  for (const s of sessions) totals.set(dayKey(s.startedAt), (totals.get(dayKey(s.startedAt)) ?? 0) + s.durationSec / 60);
  const out: { day: string; minutes: number }[] = [];
  const today = new Date(now);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12);
    const key = dayKey(d.getTime());
    out.push({ day: key, minutes: totals.get(key) ?? 0 });
  }
  return out;
}

/** Consecutive days with practice, ending today (or yesterday if nothing yet today). */
export function currentStreak(sessions: PracticeSession[], now = Date.now()): number {
  const days = new Set(sessions.map((s) => dayKey(s.startedAt)));
  const t = new Date(now);
  let offset = days.has(dayKey(now)) ? 0 : 1;
  let streak = 0;
  while (days.has(dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - offset, 12).getTime()))) {
    streak++;
    offset++;
  }
  return streak;
}

export async function exportAll(): Promise<string> {
  const d = await ready();
  const [sessions, settings, checkIns, attempts] = await Promise.all([d.sessions.toArray(), d.settings.toArray(), d.checkIns.toArray(), d.attempts.toArray()]);
  return JSON.stringify(
    { schema: 'soulwave/backup@2', exportedAt: new Date().toISOString(), sessions, settings, checkIns, attempts },
    null,
    2,
  );
}

const BACKUP_SCHEMAS = ['soulwave/backup@1', 'soulwave/backup@2'];
const COMFORT = ['comfortable', 'tired', 'hoarse', 'pain'];
type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (r: Row, fields: Record<string, 'string' | 'number'>) => Object.entries(fields).every(([k, t]) => typeof r[k] === t);
const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && num(v, lo, hi);
/** Up to a day ahead tolerates clock drift; later dates would sort above real check-ins (vocal pause). */
const notFuture = (t: unknown) => typeof t === 'number' && t <= Date.now() + 86_400_000;
const ACTIVITIES = ['pitch', 'tuner', 'metronome', 'listen-repeat'];
/** Values the app reads back without clamping: a bad one could blank a screen or hang the metronome. */
const SETTING_VALUES: Record<string, (v: unknown) => boolean> = {
  a4: (v) => num(v, 415, 466),
  source: (v) => v === 'mic' || v === 'test',
  metronome: (v) =>
    isObj(v) && num(v.bpm, BPM_MIN, BPM_MAX) && int(v.beatsPerBar, 1, 16) && int(v.subdivision, 1, 4) && num(v.volume, 0, 1) &&
    ['click', 'wood', 'soft'].includes(v.sound as string),
  'lesson.listenRepeat': (v) =>
    isObj(v) && int(v.level, 0, LEVELS.length - 1) && int(v.low, 21, 108) && int(v.high, 21, 108) && (v.low as number) < (v.high as number) &&
    (v.instrument === 'piano' || v.instrument === 'guitar'),
};
const VALID: Record<'sessions' | 'settings' | 'checkIns' | 'attempts', (r: Row) => boolean> = {
  sessions: (r) =>
    has(r, { id: 'string', startedAt: 'number', endedAt: 'number', durationSec: 'number', mode: 'string' }) &&
    ACTIVITIES.includes(r.activity as string) && isObj(r.metrics) && notFuture(r.startedAt),
  settings: (r) => has(r, { key: 'string' }) && (!Object.hasOwn(SETTING_VALUES, r.key as string) || SETTING_VALUES[r.key as string](r.value)),
  checkIns: (r) => has(r, { id: 'string', at: 'number' }) && COMFORT.includes(r.voiceComfort as string) && notFuture(r.at),
  attempts: (r) => has(r, { id: 'string', at: 'number', lessonId: 'string', sessionKey: 'string', targetMidi: 'number' }),
};

/**
 * Restores a file written by `exportAll` (v0.2 `@1` or v0.3 `@2`). Every row is checked first;
 * any problem rejects the whole file and nothing is written. Rows merge by id (existing ids are replaced).
 */
export async function importBackup(json: string): Promise<Record<keyof typeof VALID, number>> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not a Soulwave backup (it is not valid JSON).');
  }
  if (!isObj(data) || !BACKUP_SCHEMAS.includes(data.schema as string)) throw new Error('This file is not a Soulwave backup.');
  const tables = {} as Record<keyof typeof VALID, Row[]>;
  for (const name of Object.keys(VALID) as (keyof typeof VALID)[]) {
    const rows = data[name] ?? [];
    if (!Array.isArray(rows) || !rows.every((r) => isObj(r) && VALID[name](r))) throw new Error(`The backup's ${name} are damaged; nothing was restored.`);
    tables[name] = rows;
  }
  const d = await ready();
  await d.transaction('rw', [d.sessions, d.settings, d.checkIns, d.attempts], async () => {
    await d.sessions.bulkPut(tables.sessions as unknown as PracticeSession[]);
    await d.settings.bulkPut(tables.settings as unknown as SettingRow[]);
    await d.checkIns.bulkPut(tables.checkIns as unknown as CheckIn[]);
    await d.attempts.bulkPut(tables.attempts as unknown as LessonAttempt[]);
  });
  return { sessions: tables.sessions.length, settings: tables.settings.length, checkIns: tables.checkIns.length, attempts: tables.attempts.length };
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await (await ready()).settings.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await (await ready()).settings.put({ key, value });
}
