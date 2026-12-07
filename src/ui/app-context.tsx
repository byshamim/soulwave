import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { InputSource } from '../audio/engine';
import { addCheckIn, getSetting, listCheckIns, setSetting } from '../db/sessions';
import type { CheckIn, VoiceComfort } from '../db/db';
import { vocalSafety, type VocalSafetyState } from '../safety/vocalSafety';

interface Settings {
  a4: number;
  source: InputSource;
}

interface AppContextValue extends Settings {
  setA4(v: number): void;
  setSource(v: InputSource): void;
  toast(message: string): void;
  /** Bumped whenever a session is saved, so the log can refresh. */
  dataVersion: number;
  notifySaved(): void;
  /** Vocal safety state derived from voice check-ins. */
  safety: VocalSafetyState;
  checkIn(voiceComfort: VoiceComfort): Promise<void>;
}

const Ctx = createContext<AppContextValue | null>(null);

const urlSource = (): InputSource | null => {
  const s = new URLSearchParams(window.location.search).get('source');
  return s === 'test' || s === 'mic' ? s : null;
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [a4, setA4State] = useState(440);
  const [source, setSourceState] = useState<InputSource>(urlSource() ?? 'mic');
  const [toastMsg, setToastMsg] = useState('');
  const [toastOpen, setToastOpen] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const safety = vocalSafety(checkIns);

  const reloadCheckIns = useCallback(() => listCheckIns(60).then(setCheckIns).catch(() => {}), []);
  const checkIn = useCallback(
    async (voiceComfort: VoiceComfort) => {
      await addCheckIn({ voiceComfort });
      await reloadCheckIns();
    },
    [reloadCheckIns],
  );

  useEffect(() => {
    reloadCheckIns();
    getSetting('a4', 440).then(setA4State).catch(() => {});
    if (!urlSource()) getSetting<InputSource>('source', 'mic').then(setSourceState).catch(() => {});
  }, []);

  const setA4 = useCallback((v: number) => {
    setA4State(v);
    setSetting('a4', v).catch(() => {});
  }, []);
  const setSource = useCallback((v: InputSource) => {
    setSourceState(v);
    setSetting('source', v).catch(() => {});
  }, []);
  const toast = useCallback((message: string) => {
    setToastMsg(message);
    setToastOpen(true);
    window.clearTimeout(timer.current);
    // Keep the text while fading out; only the open state changes.
    timer.current = window.setTimeout(() => setToastOpen(false), 3200);
  }, []);
  const notifySaved = useCallback(() => setDataVersion((v) => v + 1), []);

  return (
    <Ctx.Provider value={{ a4, source, setA4, setSource, toast, dataVersion, notifySaved, safety, checkIn }}>
      {children}
      <div className="toast" role="status" aria-live="polite" data-open={toastOpen ? 'true' : 'false'}>
        {toastMsg}
      </div>
    </Ctx.Provider>
  );
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

/** Runs `fn` every animation frame while `active`. */
export function useAnimationFrame(fn: (now: number) => void, active: boolean): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    let id = 0;
    const loop = (now: number) => {
      ref.current(now);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

export function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  if (m >= 60) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
