import { useCallback, useEffect, useRef, useState } from 'react';
import { GUITAR_PROFILE } from '../../audio/pitch/detector';
import { usePitchInput } from '../../audio/usePitchInput';
import { audioEngine } from '../../audio/engine';
import { centsFromTarget, nearestString, STANDARD_TUNING, type GuitarString } from '../../music/notes';
import { saveSession } from '../../db/sessions';
import { useAnimationFrame, useApp } from '../../ui/app-context';
import { MicGate } from '../../ui/MicGate';
import { ValidationNote } from '../../ui/ValidationNote';

const IN_TUNE_CENTS = 5;
const HOLD_SEC = 0.6;

interface TunerReadout {
  string: GuitarString;
  cents: number;
  hz: number;
}

export function TunerView() {
  const { a4, source, toast, notifySaved } = useApp();
  const input = usePitchInput(GUITAR_PROFILE, source);
  const [manual, setManual] = useState<GuitarString | null>(null);
  const [readout, setReadout] = useState<TunerReadout | null>(null);
  const [tuned, setTuned] = useState<string[]>([]);
  const needle = useRef<SVGGElement>(null);
  const holdSince = useRef<{ label: string; t: number } | null>(null);
  const lastUi = useRef(0);
  const startedAt = useRef(0);
  const saved = useRef(true);
  const tunedRef = useRef(tuned);
  tunedRef.current = tuned;
  const listening = input.status === 'listening';

  // Clear the live readout when the tuner stops.
  useEffect(() => {
    if (listening) return;
    setReadout(null);
    holdSince.current = null;
    if (needle.current) {
      needle.current.style.transform = 'rotate(0deg)';
      needle.current.dataset.state = 'none';
    }
  }, [listening]);

  useAnimationFrame((now) => {
    const f = input.latest.current;
    const freq = f?.tracked.freq ?? null;
    let r: TunerReadout | null = null;
    if (freq) {
      if (manual) r = { string: manual, cents: centsFromTarget(freq, manual.midi, a4), hz: freq };
      else {
        const n = nearestString(freq, STANDARD_TUNING, a4);
        r = { string: n.string, cents: n.cents, hz: freq };
      }
    }
    if (needle.current) {
      const c = r ? Math.max(-50, Math.min(50, r.cents)) : 0;
      needle.current.style.transform = `rotate(${c * 0.9}deg)`;
      needle.current.dataset.state = !r ? 'none' : Math.abs(r.cents) <= IN_TUNE_CENTS ? 'in' : 'out';
    }
    // Mark a string as tuned once it stays within ±5 ¢ for a moment.
    if (r && f && Math.abs(r.cents) <= IN_TUNE_CENTS) {
      const h = holdSince.current;
      if (!h || h.label !== r.string.label) holdSince.current = { label: r.string.label, t: f.t };
      else if (f.t - h.t >= HOLD_SEC && !tunedRef.current.includes(r.string.label)) {
        setTuned((x) => (x.includes(r!.string.label) ? x : [...x, r!.string.label]));
      }
    } else holdSince.current = null;

    if (now - lastUi.current > 100) {
      lastUi.current = now;
      setReadout(r);
    }
  }, listening);

  const start = useCallback(() => {
    startedAt.current = Date.now();
    saved.current = false;
    setTuned([]);
    input.start();
  }, [input.start]);

  const finish = useCallback(async () => {
    input.stop();
    if (saved.current) return;
    saved.current = true;
    const row = await saveSession({
      startedAt: startedAt.current,
      endedAt: Date.now(),
      durationSec: (Date.now() - startedAt.current) / 1000,
      mode: 'learn',
      module: 'acoustic-guitar',
      activity: 'tuner',
      metrics: { stringsTuned: tunedRef.current, a4, source },
    }).catch(() => null);
    if (row) {
      notifySaved();
      toast('Tuning session saved');
    }
  }, [input.stop, a4, source, toast, notifySaved]);

  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => () => void finishRef.current(), []);

  let guidance = listening ? 'Play one open string' : 'Tune each open string, one at a time';
  if (readout) {
    const a = Math.abs(readout.cents);
    if (a <= IN_TUNE_CENTS) guidance = 'In tune';
    else if (a > 300) guidance = `Far from ${readout.string.label} — check which string you are playing`;
    else guidance = readout.cents < 0 ? 'Tune up (tighten)' : 'Tune down (loosen)';
  }

  // Ticks for the gauge: −50 … +50 cents mapped to −45° … +45°.
  const ticks = Array.from({ length: 11 }, (_, i) => -50 + i * 10);

  return (
    <section className="view" aria-labelledby="tuner-title">
      <header className="view-head">
        <h1 id="tuner-title">Guitar tuner</h1>
        <p className="lede">Standard tuning · E A D G B E. Play single strings — the tuner can’t read chords.</p>
      </header>

      <div className="card tuner">
        <svg viewBox="-110 -110 220 130" className="gauge" role="img" aria-label="Tuning gauge">
          <path d="M -77.8 -77.8 A 110 110 0 0 1 77.8 -77.8" className="gauge-arc" />
          <path d={arc(-IN_TUNE_CENTS * 0.9, IN_TUNE_CENTS * 0.9, 100)} className="gauge-zone" />
          {ticks.map((c) => {
            const a = ((c * 0.9 - 90) * Math.PI) / 180;
            const r1 = c === 0 ? 84 : 92;
            return <line key={c} x1={Math.cos(a) * r1} y1={Math.sin(a) * r1} x2={Math.cos(a) * 102} y2={Math.sin(a) * 102} className="gauge-tick" />;
          })}
          <g ref={needle} className="needle" data-state="none">
            <line x1="0" y1="0" x2="0" y2="-96" />
          </g>
          <circle r="6" className="needle-hub" />
        </svg>
        <div className="tuner-readout">
          <div className="note-big" data-empty={!readout}>
            {readout ? readout.string.label : '—'}
          </div>
          <div className="readout-sub">
            {readout ? (
              <>
                <span>{readout.hz.toFixed(1)} Hz</span>
                <span>
                  {readout.cents >= 0 ? '+' : '−'}
                  {Math.abs(Math.round(readout.cents))}¢
                </span>
              </>
            ) : (
              <span>&nbsp;</span>
            )}
          </div>
          <p className="offset-text" aria-live="polite">
            {guidance}
          </p>
        </div>

        <div className="strings" role="group" aria-label="Choose a string or automatic">
          <button type="button" className={`chip ${manual === null ? 'is-active' : ''}`} onClick={() => setManual(null)} aria-pressed={manual === null}>
            Auto
          </button>
          {STANDARD_TUNING.map((s) => (
            <button
              type="button"
              key={s.label}
              className={`chip ${manual?.label === s.label ? 'is-active' : ''} ${readout?.string.label === s.label ? 'is-heard' : ''}`}
              onClick={() => setManual(s)}
              onDoubleClick={() => audioEngine.playNote('guitar', s.midi, { a4, durationSec: 2 }).catch(() => {})}
              aria-pressed={manual?.label === s.label}
              aria-label={`String ${s.number}, ${s.label}${tuned.includes(s.label) ? ', tuned' : ''}`}
            >
              {s.label}
              {tuned.includes(s.label) && <span className="check" aria-hidden="true"> ✓</span>}
            </button>
          ))}
        </div>
        <p className="hint">Tip: tap a string to lock the tuner to it; double-tap to hear its reference pitch.</p>
      </div>

      <MicGate status={input.status} error={input.error} source={source} onStart={start} onStop={finish} startLabel="Start tuner" />
      <ValidationNote />
    </section>
  );
}

function arc(fromDeg: number, toDeg: number, r: number): string {
  const p = (d: number) => {
    const a = ((d - 90) * Math.PI) / 180;
    return `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  };
  return `M ${p(fromDeg)} A ${r} ${r} 0 0 1 ${p(toDeg)}`;
}
