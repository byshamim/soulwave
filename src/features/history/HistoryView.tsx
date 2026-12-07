import { useEffect, useMemo, useRef, useState } from 'react';
import type { PracticeSession } from '../../db/db';
import { clearSessions, countSessions, currentStreak, dayKey, deleteSession, exportAll, importBackup, listSessions, minutesPerDay } from '../../db/sessions';
import { midiToName } from '../../music/notes';
import { formatDuration, useApp } from '../../ui/app-context';

const ACTIVITY_LABEL: Record<PracticeSession['activity'], string> = {
  pitch: 'Voice',
  tuner: 'Tuning',
  metronome: 'Rhythm',
  'listen-repeat': 'Listen & Repeat',
};

function details(s: PracticeSession): string {
  const m = s.metrics;
  const parts: string[] = [];
  if (s.activity === 'pitch') {
    if (typeof m.voicedSec === 'number') parts.push(`voiced ${formatDuration(m.voicedSec)}`);
    if (typeof m.targetMidi === 'number') parts.push(`target ${midiToName(m.targetMidi).label}`);
    if (typeof m.withinTolerancePct === 'number') parts.push(`${Math.round(m.withinTolerancePct)}% within ±${m.toleranceCents ?? 20}¢`);
    if (typeof m.steadinessCents === 'number') parts.push(`steadiness ±${Math.round(m.steadinessCents)}¢`);
    if (typeof m.lowestMidi === 'number' && typeof m.highestMidi === 'number')
      parts.push(`range ${midiToName(m.lowestMidi).label}–${midiToName(m.highestMidi).label}`);
  } else if (s.activity === 'tuner') {
    const t = Array.isArray(m.stringsTuned) ? m.stringsTuned : [];
    parts.push(t.length ? `tuned ${t.join(' ')}` : 'no strings marked tuned');
  } else if (s.activity === 'listen-repeat') {
    if (typeof m.attempts === 'number') parts.push(`${m.passed ?? 0} of ${m.scored ?? m.attempts} matched`);
    if (typeof m.level === 'number') parts.push(`level ${m.level}`);
    if (typeof m.toleranceCents === 'number') parts.push(`±${m.toleranceCents}¢`);
    if (typeof m.meanAbsCents === 'number') parts.push(`average error ${Math.round(m.meanAbsCents)}¢`);
    if (typeof m.instrument === 'string') parts.push(m.instrument);
  } else if (s.activity === 'metronome') {
    parts.push(`${m.bpm} BPM`, `${m.beatsPerBar}/bar`);
  }
  return parts.join(' · ');
}

function dayLabel(key: string): string {
  const today = dayKey(Date.now());
  const yesterday = dayKey(Date.now() - 86400000);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  const [y, mo, d] = key.split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function HistoryView() {
  const { dataVersion, toast } = useApp();
  const [sessions, setSessions] = useState<PracticeSession[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const restoreInput = useRef<HTMLInputElement>(null);

  // shortcut: the list, chart and streak use the newest 500 entries; the count is exact. Page the list if logs grow far beyond that.
  const reload = () => {
    listSessions(500).then(setSessions).catch(() => setSessions([]));
    countSessions().then(setTotal).catch(() => setTotal(null));
  };
  useEffect(() => {
    reload();
  }, [dataVersion]);

  const week = useMemo(() => (sessions ? minutesPerDay(sessions, 14) : []), [sessions]);
  const maxMin = Math.max(10, ...week.map((d) => d.minutes));
  const weekMinutes = week.slice(-7).reduce((a, d) => a + d.minutes, 0);
  const streak = sessions ? currentStreak(sessions) : 0;

  const groups = useMemo(() => {
    const g = new Map<string, PracticeSession[]>();
    for (const s of sessions ?? []) {
      const k = dayKey(s.startedAt);
      g.set(k, [...(g.get(k) ?? []), s]);
    }
    return [...g.entries()];
  }, [sessions]);

  const onExport = async () => {
    const blob = new Blob([await exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `soulwave-backup-${dayKey(Date.now())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const onRestore = async (file: File | undefined) => {
    if (restoreInput.current) restoreInput.current.value = '';
    if (!file || !confirm('Restore this backup? Entries, settings and check-ins in it are added to this device; entries with the same id are replaced.')) return;
    try {
      const n = await importBackup(await file.text());
      toast(`Restored ${n.sessions} log ${n.sessions === 1 ? 'entry' : 'entries'} and ${n.checkIns} check-in${n.checkIns === 1 ? '' : 's'}. Reloading…`);
      // Settings and voice check-ins are read at start-up (the vocal pause depends on them): reload so they apply.
      setTimeout(() => location.reload(), 1200);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'This backup could not be restored.');
    }
  };

  const onDelete = async (id: string) => {
    if (!confirm('Delete this entry from your log?')) return;
    await deleteSession(id);
    reload();
  };

  const onClear = async () => {
    if (!confirm('Delete your whole practice log from this device? This cannot be undone.')) return;
    await clearSessions();
    reload();
    toast('Practice log cleared');
  };

  return (
    <section className="view" aria-labelledby="log-title">
      <header className="view-head">
        <h1 id="log-title">Practice log</h1>
        <p className="lede">Stored only on this device. No audio is saved — just times and simple measurements.</p>
      </header>

      <div className="card">
        <dl className="stats">
          <div>
            <dt>Last 7 days</dt>
            <dd>{Math.round(weekMinutes)} min</dd>
          </div>
          <div>
            <dt>Days in a row</dt>
            <dd>{streak}</dd>
          </div>
          <div>
            <dt>Sessions</dt>
            <dd>{total ?? sessions?.length ?? '—'}</dd>
          </div>
        </dl>
        <div className="bars" role="img" aria-label={`Minutes practised per day over the last 14 days. Total this week ${Math.round(weekMinutes)} minutes.`}>
          {week.map((d) => (
            <div key={d.day} className="bar-col" title={`${d.day}: ${Math.round(d.minutes)} min`}>
              <div className="bar" style={{ height: `${(d.minutes / maxMin) * 100}%` }} data-empty={d.minutes === 0} />
              <span>{new Date(d.day + 'T12:00').toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
            </div>
          ))}
        </div>
      </div>

      {sessions && sessions.length === 0 && (
        <div className="card empty">
          <p>Nothing here yet. Sessions from Voice, Lesson, Tuner and Rhythm appear here when you press stop.</p>
        </div>
      )}

      {groups.map(([day, items]) => (
        <div className="card log-day" key={day}>
          <h2>{dayLabel(day)}</h2>
          <ul>
            {items.map((s) => (
              <li key={s.id}>
                <div>
                  <strong>{ACTIVITY_LABEL[s.activity]}</strong>
                  <span className="muted">
                    {' '}
                    · {new Date(s.startedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} · {formatDuration(s.durationSec)}
                  </span>
                  <div className="muted small">{details(s)}</div>
                </div>
                <button type="button" className="icon-btn" aria-label="Delete entry" onClick={() => onDelete(s.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="row log-actions wrap">
        {sessions && sessions.length > 0 && (
          <button type="button" className="ghost-btn" onClick={onExport}>
            Export backup (JSON)
          </button>
        )}
        <button type="button" className="ghost-btn" onClick={() => restoreInput.current?.click()}>
          Restore backup
        </button>
        <input ref={restoreInput} type="file" accept="application/json,.json" hidden onChange={(e) => onRestore(e.target.files?.[0])} />
        {sessions && sessions.length > 0 && (
          <button type="button" className="ghost-btn danger" onClick={onClear}>
            Delete all
          </button>
        )}
      </div>
    </section>
  );
}
