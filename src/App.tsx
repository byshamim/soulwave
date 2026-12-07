import { useEffect, useRef, useState } from 'react';
import { PitchView } from './features/pitch/PitchView';
import { TunerView } from './features/tuner/TunerView';
import { MetronomeView } from './features/metronome/MetronomeView';
import { HistoryView } from './features/history/HistoryView';
import { ListenRepeatView } from './features/lesson/ListenRepeatView';
import { useApp } from './ui/app-context';
import { requestPersistentStorage } from './db/db';

type Tab = 'voice' | 'lesson' | 'tuner' | 'rhythm' | 'log';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'voice', label: 'Voice', icon: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3' },
  { id: 'lesson', label: 'Lesson', icon: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z' },
  { id: 'tuner', label: 'Tuner', icon: 'M4 18 12 6l8 12M8 12h8M12 6V2' },
  { id: 'rhythm', label: 'Rhythm', icon: 'M8 21h8l-2-17h-4L8 21Zm4-5 5-9' },
  { id: 'log', label: 'Log', icon: 'M4 5h16M4 12h16M4 19h10' },
];

const initialTab = (): Tab => {
  const t = new URLSearchParams(window.location.search).get('tab');
  return TABS.some((x) => x.id === t) ? (t as Tab) : 'voice';
};

export function App() {
  const { safety } = useApp();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    requestPersistentStorage();
    const onUpdate = (e: Event) => {
      const fn = (e as CustomEvent<() => void>).detail;
      setApplyUpdate(() => fn);
    };
    window.addEventListener('soulwave:update-ready', onUpdate);
    return () => window.removeEventListener('soulwave:update-ready', onUpdate);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>Soulwave</span>
        </div>
        {safety.vocalPaused && (
          <button type="button" className="resting-pill" onClick={() => setTab('voice')} title="Vocal exercises are paused">
            Voice resting
          </button>
        )}
        <nav className="modes" aria-label="Practice modes">
          <span className="mode is-active" aria-current="page">
            Learn
          </span>
          <span className="mode is-soon" title="Coming in a later milestone">
            Liberate
          </span>
          <span className="mode is-soon" title="Coming in a later milestone">
            Create
          </span>
        </nav>
        <button type="button" className="icon-btn" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </header>

      {applyUpdate && (
        <div className="update-banner" role="status">
          <span>A new version of Soulwave is ready.</span>
          <button type="button" className="ghost-btn" onClick={() => applyUpdate()}>
            Reload
          </button>
          <button type="button" className="icon-btn" aria-label="Later" onClick={() => setApplyUpdate(null)}>
            ×
          </button>
        </div>
      )}

      <main id="main">
        {tab === 'voice' && <PitchView />}
        {tab === 'lesson' && <ListenRepeatView />}
        {tab === 'tuner' && <TunerView />}
        {tab === 'rhythm' && <MetronomeView />}
        {tab === 'log' && <HistoryView />}
      </main>

      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <button type="button" key={t.id} className={tab === t.id ? 'is-active' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

function SettingsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const { a4, setA4, source, setSource } = useApp();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="sheet" onClose={onClose} aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>

      <label className="field">
        <span>Reference pitch A4</span>
        <div className="row">
          <input type="number" min={415} max={466} step={1} value={a4} onChange={(e) => setA4(Math.min(466, Math.max(415, Number(e.target.value) || 440)))} />
          <span>Hz</span>
          <button type="button" className={`chip ${a4 === 440 ? 'is-active' : ''}`} onClick={() => setA4(440)}>
            440
          </button>
          <button type="button" className={`chip ${a4 === 432 ? 'is-active' : ''}`} onClick={() => setA4(432)}>
            432
          </button>
        </div>
        <small>440 Hz is the common standard. Keep the same value as your guitar tuning.</small>
      </label>

      <fieldset className="field">
        <legend>Sound input</legend>
        <label className="check-row">
          <input type="radio" name="source" checked={source === 'mic'} onChange={() => setSource('mic')} />
          Microphone
        </label>
        <label className="check-row">
          <input type="radio" name="source" checked={source === 'test'} onChange={() => setSource('test')} />
          Test tone — checks the app without singing
        </label>
      </fieldset>

      <div className="field about">
        <h3>Privacy</h3>
        <p>Everything stays on this device. Sound is analysed live and never recorded or uploaded. The practice log keeps only times, simple numbers and your voice check-ins.</p>
        <h3>What this app measures</h3>
        <p>
          One pitch at a time (a voice or a single string). It cannot read chords, cannot reliably follow voice and guitar at the same time, and does not
          assess emotions, energy or vocal health.
        </p>
        <h3>Voice safety</h3>
        <p>
          If your voice feels hoarse or painful, say so in the voice check-in: all vocal exercises pause until you report that it feels comfortable
          again. If it is severe or lasts more than two weeks, please see a doctor (ENT) or a voice therapist.
        </p>
      </div>

      <form method="dialog">
        <button className="primary-btn" type="submit">
          Done
        </button>
      </form>
    </dialog>
  );
}
