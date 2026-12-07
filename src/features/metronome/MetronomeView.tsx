import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/engine';
import { BPM_MAX, BPM_MIN, clampBpm, DEFAULT_METRONOME, Metronome, tapTempo, type ClickSound, type MetronomeSettings } from '../../audio/metronome';
import { getSetting, saveSession, setSetting } from '../../db/sessions';
import { useAnimationFrame, useApp } from '../../ui/app-context';

const SUBDIVISIONS: { value: number; label: string }[] = [
  { value: 1, label: '♩' },
  { value: 2, label: '♪♪' },
  { value: 3, label: '3' },
  { value: 4, label: '♬♬' },
];

export function MetronomeView() {
  const { toast, notifySaved } = useApp();
  const [settings, setSettings] = useState<MetronomeSettings>(DEFAULT_METRONOME);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<number | null>(null);
  const metro = useRef<Metronome | null>(null);
  const taps = useRef<number[]>([]);
  const startedAt = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    getSetting<MetronomeSettings>('metronome', DEFAULT_METRONOME)
      .then((s) => setSettings({ ...DEFAULT_METRONOME, ...s }))
      .catch(() => {});
  }, []);

  const update = (patch: Partial<MetronomeSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch, bpm: clampBpm(patch.bpm ?? prev.bpm) };
      metro.current?.update(next);
      setSetting('metronome', next).catch(() => {});
      return next;
    });
  };

  useAnimationFrame(() => {
    const t = metro.current?.currentTick();
    const b = t ? t.beat : null;
    setBeat((prev) => (prev === b ? prev : b));
  }, running);

  const stop = useCallback(async () => {
    if (!metro.current) return;
    metro.current.stop();
    metro.current = null;
    setRunning(false);
    setBeat(null);
    const s = settingsRef.current;
    const row = await saveSession({
      startedAt: startedAt.current,
      endedAt: Date.now(),
      durationSec: (Date.now() - startedAt.current) / 1000,
      mode: 'learn',
      module: 'ear-training-rhythm',
      activity: 'metronome',
      metrics: { bpm: s.bpm, beatsPerBar: s.beatsPerBar, subdivision: s.subdivision },
    }).catch(() => null);
    if (row && row.durationSec >= 10) {
      notifySaved();
      toast('Rhythm practice saved');
    } else if (row) notifySaved();
  }, [toast, notifySaved]);

  const start = useCallback(async () => {
    if (metro.current) return;
    const ctx = await audioEngine.resume();
    metro.current = new Metronome(ctx, settingsRef.current);
    metro.current.start();
    startedAt.current = Date.now();
    setRunning(true);
  }, []);

  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => void stopRef.current(), []);

  // Space bar toggles start/stop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const el = e.target as HTMLElement;
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(el.tagName)) return;
      e.preventDefault();
      if (metro.current) stopRef.current();
      else start();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [start]);

  const onTap = () => {
    const now = performance.now();
    taps.current = [...taps.current.filter((t) => now - t < 8000), now];
    const bpm = tapTempo(taps.current);
    if (bpm) update({ bpm });
  };

  return (
    <section className="view" aria-labelledby="metro-title">
      <header className="view-head">
        <h1 id="metro-title">Rhythm</h1>
        <p className="lede">A steady pulse for strumming, chord changes and singing. Space bar starts and stops.</p>
      </header>

      <div className="card metro">
        <div className="beats" aria-hidden="true">
          {Array.from({ length: settings.beatsPerBar }, (_, i) => (
            <span key={i} className={`beat-dot ${i === 0 && settings.accentFirstBeat ? 'is-accent' : ''} ${beat === i ? 'is-on' : ''}`} />
          ))}
        </div>

        <div className="bpm-row">
          <button type="button" className="round-btn" aria-label="Slower by 5" onClick={() => update({ bpm: settings.bpm - 5 })}>
            −5
          </button>
          <button type="button" className="round-btn" aria-label="Slower by 1" onClick={() => update({ bpm: settings.bpm - 1 })}>
            −
          </button>
          <div className="bpm">
            <output aria-live="polite" aria-label="Beats per minute">
              {settings.bpm}
            </output>
            <span>BPM</span>
          </div>
          <button type="button" className="round-btn" aria-label="Faster by 1" onClick={() => update({ bpm: settings.bpm + 1 })}>
            +
          </button>
          <button type="button" className="round-btn" aria-label="Faster by 5" onClick={() => update({ bpm: settings.bpm + 5 })}>
            +5
          </button>
        </div>
        <input
          type="range"
          min={BPM_MIN}
          max={BPM_MAX}
          value={settings.bpm}
          onChange={(e) => update({ bpm: Number(e.target.value) })}
          aria-label="Tempo"
          className="slider"
        />

        <div className="controls-grid">
          <label>
            Beats per bar
            <select value={settings.beatsPerBar} onChange={(e) => update({ beatsPerBar: Number(e.target.value) })}>
              {[2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sound
            <select value={settings.sound} onChange={(e) => update({ sound: e.target.value as ClickSound })}>
              <option value="wood">Wood</option>
              <option value="click">Click</option>
              <option value="soft">Soft</option>
            </select>
          </label>
          <fieldset className="seg">
            <legend>Subdivision</legend>
            {SUBDIVISIONS.map((s) => (
              <button
                type="button"
                key={s.value}
                className={`chip ${settings.subdivision === s.value ? 'is-active' : ''}`}
                aria-pressed={settings.subdivision === s.value}
                aria-label={['Quarter notes', 'Eighth notes', 'Triplets', 'Sixteenth notes'][s.value - 1]}
                onClick={() => update({ subdivision: s.value })}
              >
                {s.label}
              </button>
            ))}
          </fieldset>
          <label className="check-row">
            <input type="checkbox" checked={settings.accentFirstBeat} onChange={(e) => update({ accentFirstBeat: e.target.checked })} />
            Accent the first beat
          </label>
          <label>
            Volume
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => update({ volume: Number(e.target.value) })} />
          </label>
        </div>

        <div className="row">
          <button type="button" className="ghost-btn" onClick={onTap}>
            Tap tempo
          </button>
        </div>
      </div>

      <div className="mic-gate">
        <button type="button" className={`primary-btn ${running ? 'is-on' : ''}`} onClick={running ? stop : start} aria-pressed={running}>
          <span className="dot" aria-hidden="true" />
          {running ? 'Stop' : 'Start metronome'}
        </button>
      </div>
    </section>
  );
}
