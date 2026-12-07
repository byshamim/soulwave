import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { SoulwaveDB, migrateLegacy, setDatabaseForTests } from './db';
import { countSessions, importBackup, addAttempt, listAttempts, addCheckIn, listCheckIns, clearSessions, currentStreak, dayKey, deleteSession, exportAll, getSetting, listSessions, minutesPerDay, saveSession, setSetting } from './sessions';

let n = 0;
beforeEach(() => {
  setDatabaseForTests(new SoulwaveDB(`test-${n++}`));
});

const base = (startedAt: number, durationSec = 60) => ({
  startedAt,
  endedAt: startedAt + durationSec * 1000,
  durationSec,
  mode: 'learn' as const,
  activity: 'pitch' as const,
  metrics: { withinTolerancePct: 50 },
});

describe('session storage', () => {
  it('saves and lists sessions newest first', async () => {
    await saveSession(base(1000));
    await saveSession(base(3000));
    await saveSession(base(2000));
    const all = await listSessions();
    expect(all.map((s) => s.startedAt)).toEqual([3000, 2000, 1000]);
    expect(all[0].id).toMatch(/[0-9a-f-]{36}/);
  });

  it('skips sessions that are too short to be meaningful', async () => {
    expect(await saveSession(base(1000, 1))).toBeNull();
    expect(await listSessions()).toHaveLength(0);
  });

  it('deletes one or all sessions', async () => {
    const a = await saveSession(base(1000));
    await saveSession(base(2000));
    await deleteSession(a!.id);
    expect(await listSessions()).toHaveLength(1);
    await clearSessions();
    expect(await listSessions()).toHaveLength(0);
  });

  it('exports a JSON backup', async () => {
    await saveSession(base(1000));
    await setSetting('a4', 432);
    const data = JSON.parse(await exportAll());
    expect(data.schema).toBe('soulwave/backup@2');
    expect(data.attempts).toEqual([]);
    expect(data.sessions).toHaveLength(1);
    expect(data.settings).toEqual([{ key: 'a4', value: 432 }]);
  });

  it('stores lesson attempts and deletes them with their session', async () => {
    const attempt = (sessionKey: string, at: number, passed: boolean) => ({
      at, lessonId: 'listen-repeat-note', module: 'vocal-academy' as const, sessionKey, instrument: 'piano' as const,
      targetMidi: 57, a4: 440, level: 0, toleranceCents: 30, passed, feedback: passed ? 'on-target' : 'flat',
      issues: passed ? [] : ['flat'], medianCents: passed ? 4 : -40, spreadCents: 9, settleSec: 0.2, voicedSec: 1.9, octaveOffset: 0, decision: 'new-note',
    });
    const s = await saveSession({ ...base(1000), id: 'lesson-1', activity: 'listen-repeat' });
    expect(s!.id).toBe('lesson-1');
    await addAttempt(attempt('lesson-1', 1, false));
    await addAttempt(attempt('lesson-1', 2, true));
    await addAttempt(attempt('other', 3, true));
    const all = await listAttempts('listen-repeat-note');
    expect(all.map((a) => a.at)).toEqual([3, 2, 1]);
    await deleteSession('lesson-1');
    expect((await listAttempts()).map((a) => a.sessionKey)).toEqual(['other']);
    await clearSessions();
    expect(await listAttempts()).toEqual([]);
  });

  it('stores settings with fallbacks', async () => {
    expect(await getSetting('a4', 440)).toBe(440);
    await setSetting('a4', 432);
    expect(await getSetting('a4', 440)).toBe(432);
  });
});

describe('practice summaries', () => {
  const now = new Date(2026, 11, 5, 18).getTime();
  const daysAgo = (d: number) => new Date(2026, 11, 5 - d, 9).getTime();

  it('totals minutes per local day', () => {
    const s = [base(daysAgo(0), 300), base(daysAgo(0), 120), base(daysAgo(2), 600)].map((x, i) => ({ ...x, id: String(i) }));
    const m = minutesPerDay(s, 3, now);
    expect(m).toEqual([
      { day: dayKey(daysAgo(2)), minutes: 10 },
      { day: dayKey(daysAgo(1)), minutes: 0 },
      { day: dayKey(daysAgo(0)), minutes: 7 },
    ]);
  });

  it('counts the current streak, allowing today to be still empty', () => {
    const mk = (d: number[]) => d.map((x, i) => ({ ...base(daysAgo(x)), id: String(i) }));
    expect(currentStreak(mk([0, 1, 2, 4]), now)).toBe(3);
    expect(currentStreak(mk([1, 2]), now)).toBe(2);
    expect(currentStreak(mk([3]), now)).toBe(0);
  });
});

describe('voice check-ins', () => {
  it('stores check-ins newest first and includes them in the backup', async () => {
    await addCheckIn({ voiceComfort: 'comfortable', at: 1000 });
    await addCheckIn({ voiceComfort: 'hoarse', at: 2000 });
    const all = await listCheckIns();
    expect(all.map((c) => c.voiceComfort)).toEqual(['hoarse', 'comfortable']);
    expect(JSON.parse(await exportAll()).checkIns).toHaveLength(2);
  });
});

describe('migration from the pre-rename database', () => {
  it('copies sessions and settings once and leaves the old database intact', async () => {
    const legacyName = `legacy-${n++}`;
    const legacy = new Dexie(legacyName);
    legacy.version(1).stores({ sessions: 'id, startedAt, activity, mode', settings: 'key' });
    await legacy.table('sessions').bulkAdd([
      { ...base(1000), id: 'a' },
      { ...base(2000), id: 'b' },
    ]);
    await legacy.table('settings').put({ key: 'a4', value: 432 });
    legacy.close();

    const target = new SoulwaveDB(`target-${n++}`);
    expect(await migrateLegacy(target, legacyName)).toBe(2);
    expect(await target.sessions.count()).toBe(2);
    expect((await target.settings.get('a4'))?.value).toBe(432);

    // Second run is a no-op (no duplicates even if the old data is still there).
    expect(await migrateLegacy(target, legacyName)).toBe(0);
    expect(await target.sessions.count()).toBe(2);
    expect(await Dexie.exists(legacyName)).toBe(true);
  });

  it('does nothing when there is no legacy database', async () => {
    const target = new SoulwaveDB(`target-${n++}`);
    expect(await migrateLegacy(target, 'does-not-exist')).toBe(0);
    expect(await target.sessions.count()).toBe(0);
  });
});

describe('lesson persistence and counts', () => {
  it('saveSession with an existing id replaces the row (lesson checkpoint)', async () => {
    await saveSession({ ...base(1000), id: 'L1', metrics: { attempts: 1 } });
    await saveSession({ ...base(1000, 90), id: 'L1', metrics: { attempts: 2 } });
    const all = await listSessions();
    expect(all).toHaveLength(1);
    expect(all[0].metrics.attempts).toBe(2);
    expect(all[0].durationSec).toBe(90);
  });

  it('counts every session, beyond the 500 the Log lists', async () => {
    await Promise.all(Array.from({ length: 501 }, (_, i) => saveSession(base(1000 + i))));
    expect(await countSessions()).toBe(501);
  });
});

const bk = (t: Record<string, unknown[]>) => JSON.stringify({ schema: 'soulwave/backup@2', sessions: [], settings: [], checkIns: [], attempts: [], ...t });

describe('restore from backup', () => {
  it('accepts valid settings for the known keys and unknown keys as they are', async () => {
    const settings = [
      { key: 'a4', value: 432 },
      { key: 'metronome', value: { bpm: 90, beatsPerBar: 3, subdivision: 2, accentFirstBeat: true, sound: 'wood', volume: 0.5 } },
      { key: 'lesson.listenRepeat', value: { low: 55, high: 67, level: 3, instrument: 'guitar', closeMic: true } },
      { key: 'migratedFrom', value: 'inner-voice' },
    ];
    expect((await importBackup(bk({ settings }))).settings).toBe(4);
    expect(await getSetting('a4', 440)).toBe(432);
  });

  const attempt = { lessonId: 'l', module: 'vocal-academy' as const, sessionKey: 'S', instrument: 'piano' as const, targetMidi: 60, a4: 440, level: 0, toleranceCents: 30, passed: true, feedback: 'on-target', issues: [], medianCents: 2, spreadCents: 5, settleSec: 0.1, voicedSec: 2, octaveOffset: 0, decision: 'stay' };

  async function seed() {
    await saveSession({ ...base(1000), id: 'S' });
    await setSetting('a4', 442);
    await addCheckIn({ voiceComfort: 'tired', at: 5 });
    await addAttempt({ ...attempt, at: 6 });
  }

  it('round-trips an exported backup into an empty database', async () => {
    await seed();
    const json = await exportAll();
    setDatabaseForTests(new SoulwaveDB(`test-${n++}`));
    const counts = await importBackup(json);
    expect(counts).toEqual({ sessions: 1, settings: 1, checkIns: 1, attempts: 1 });
    expect((await listSessions())[0].id).toBe('S');
    expect(await getSetting('a4', 440)).toBe(442);
    expect(await listCheckIns()).toHaveLength(1);
    expect(await listAttempts()).toHaveLength(1);
  });

  it('merges by id: restoring twice does not duplicate rows', async () => {
    await seed();
    const json = await exportAll();
    await importBackup(json);
    await importBackup(json);
    expect(await countSessions()).toBe(1);
    expect(await listAttempts()).toHaveLength(1);
    expect(await listCheckIns()).toHaveLength(1);
  });

  it('accepts a v0.2 backup (soulwave/backup@1, no attempts)', async () => {
    const v1 = JSON.stringify({ schema: 'soulwave/backup@1', sessions: [{ ...base(1000), id: 'old' }], settings: [], checkIns: [] });
    expect(await importBackup(v1)).toEqual({ sessions: 1, settings: 0, checkIns: 0, attempts: 0 });
  });

  it.each([
    ['not JSON', '{oops'],
    ['an unknown schema', JSON.stringify({ schema: 'other/backup@9', sessions: [] })],
    ['a session without startedAt', JSON.stringify({ schema: 'soulwave/backup@2', sessions: [{ id: 'x', durationSec: 5, activity: 'pitch', mode: 'learn', metrics: {} }], settings: [], checkIns: [], attempts: [] })],
    ['a check-in with an unknown comfort', JSON.stringify({ schema: 'soulwave/backup@2', sessions: [], settings: [], checkIns: [{ id: 'c', at: 1, voiceComfort: 'great' }], attempts: [] })],
    ['an attempt without a sessionKey', JSON.stringify({ schema: 'soulwave/backup@2', sessions: [], settings: [], checkIns: [], attempts: [{ id: 'a', at: 1, lessonId: 'l', targetMidi: 60 }] })],
    ['a lesson level that does not exist', bk({ settings: [{ key: 'lesson.listenRepeat', value: { low: 57, high: 69, level: 7, instrument: 'piano', closeMic: false } }] })],
    ['a metronome with a negative subdivision', bk({ settings: [{ key: 'metronome', value: { bpm: 72, beatsPerBar: 4, subdivision: -1, accentFirstBeat: true, sound: 'click', volume: 0.8 } }] })],
    ['a non-numeric A4', bk({ settings: [{ key: 'a4', value: 'abc' }] })],
    ['a check-in dated in the future (would override later pain reports)', bk({ checkIns: [{ id: 'c', at: Date.now() + 3 * 86_400_000, voiceComfort: 'comfortable' }] })],
    ['a session with an unknown activity', bk({ sessions: [{ ...base(1000), id: 's', activity: 'drums' }] })],
  ])('rejects %s and writes nothing', async (_, json) => {
    await saveSession({ ...base(1000), id: 'keep' });
    await expect(importBackup(json)).rejects.toThrow(/backup/i);
    expect((await listSessions()).map((s) => s.id)).toEqual(['keep']);
  });

  it('writes nothing when one valid-looking row fails mid-batch', async () => {
    const good = { ...base(1000), id: 'g' };
    const json = JSON.stringify({ schema: 'soulwave/backup@2', sessions: [good, { ...good, id: 7 }], settings: [], checkIns: [], attempts: [] });
    await expect(importBackup(json)).rejects.toThrow(/backup/i);
    expect(await countSessions()).toBe(0);
  });
});
