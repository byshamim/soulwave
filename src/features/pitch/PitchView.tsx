import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../../audio/engine';
import { VOICE_PROFILE } from '../../audio/pitch/detector';
import { PitchSessionStats, SteadinessWindow } from '../../audio/pitch/stats';
import { usePitchInput, type LiveFrame } from '../../audio/usePitchInput';
import { freqToMidi, midiToName, readNote } from '../../music/notes';
import { saveSession } from '../../db/sessions';
import { formatDuration, useAnimationFrame, useApp } from '../../ui/app-context';
import { MicGate } from '../../ui/MicGate';
import { VoiceCheckIn } from '../../ui/VoiceCheckIn';
import { canStart } from '../../safety/vocalSafety';
import { PitchTraceRenderer, type TracePoint } from './PitchTrace';
import { ValidationNote } from '../../ui/ValidationNote';

/** While the voice is paused the screen offers no vocal exercise of any kind (vocal-safety rule). */
export function voiceLede(vocalAllowed: boolean): string {
  return vocalAllowed
    ? 'Sing or hum. This shows the pitch you are making — it measures, it doesn’t judge.'
    : 'Voice practice is paused. It resumes when your check-in says your voice is comfortable.';
}

const TOLERANCE = 20; // cents
const TARGET_MIN = 45; // A2
const TARGET_MAX = 81; // A5

interface Readout {
  label: string;
  hz: number;
  cents: number; // from nearest note
  offset: number | null; // cents from target
}

function describeOffset(offset: number): string {
  const a = Math.abs(offset);
  if (a <= TOLERANCE) return 'on the target';
  const dir = offset > 0 ? 'above' : 'below';
  if (a < 100) return `${Math.round(a)}¢ ${dir} the target`;
  const semis = Math.round(a / 100);
  return `about ${semis} semitone${semis === 1 ? '' : 's'} ${dir}`;
}

export function PitchView() {
  const { a4, source, toast, notifySaved, safety } = useApp();
  const vocalAllowed = canStart('pitch', safety);
  const input = usePitchInput(VOICE_PROFILE, source);
  const [target, setTarget] = useState<number | null>(null);
  const [readout, setReadout] = useState<Readout | null>(null);
  const [live, setLive] = useState({ voiced: 0, within: null as number | null, steadiness: null as number | null, low: null as number | null, high: null as number | null });

  const stats = useRef<PitchSessionStats | null>(null);
  const steady = useRef(new SteadinessWindow(1));
  const points = useRef<TracePoint[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<PitchTraceRenderer | null>(null);
  const marker = useRef<HTMLDivElement>(null);
  const lastUi = useRef(0);
  const saved = useRef(true);
  const startedAt = useRef(0);
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    stats.current?.setTarget(target);
  }, [target]);

  // Per-frame bookkeeping (≈ 47 frames/s).
  useEffect(() => {
    return input.subscribe((f: LiveFrame) => {
      const freq = f.tracked.freq;
      stats.current?.add(f.t, f.dt, freq, f.tracked.rawFreq);
      steady.current.push(f.t, f.tracked.rawFreq);
      points.current.push({ t: f.t, midi: freq ? freqToMidi(freq, a4) : null });
      if (points.current.length > 600) points.current.splice(0, points.current.length - 600);
    });
  }, [input.subscribe, a4]);

  const listening = input.status === 'listening';

  // Clear the live readout when listening stops, so nothing looks "live" afterwards.
  useEffect(() => {
    if (listening) return;
    setReadout(null);
    if (marker.current) marker.current.dataset.state = 'none';
  }, [listening]);

  useAnimationFrame((now) => {
    const f = input.latest.current;
    if (!renderer.current && canvas.current) renderer.current = new PitchTraceRenderer(canvas.current);
    const tNow = f?.t ?? 0;
    renderer.current?.draw(points.current, tNow, targetRef.current, TOLERANCE, now);

    const freq = f?.tracked.freq ?? null;
    const reading = freq ? readNote(freq, a4) : null;
    const offset = reading && targetRef.current !== null ? (reading.midi - targetRef.current) * 100 : null;
    const meterCents = offset ?? reading?.cents ?? 0;
    if (marker.current) {
      const clamped = Math.max(-50, Math.min(50, meterCents));
      marker.current.style.left = `${50 + clamped}%`;
      marker.current.dataset.state = !reading ? 'none' : Math.abs(meterCents) <= TOLERANCE ? 'in' : 'out';
    }

    if (now - lastUi.current > 120) {
      lastUi.current = now;
      setReadout(reading && freq ? { label: `${reading.name}${reading.octave}`, hz: freq, cents: reading.cents, offset } : null);
      const s = stats.current?.summary();
      setLive({
        voiced: s?.voicedSec ?? 0,
        within: s?.withinTolerancePct ?? null,
        steadiness: steady.current.value(),
        low: s?.lowestMidi ?? null,
        high: s?.highestMidi ?? null,
      });
    }
  }, listening);

  const start = useCallback(() => {
    stats.current = new PitchSessionStats(target, a4, TOLERANCE);
    steady.current.clear();
    points.current = [];
    saved.current = false;
    startedAt.current = Date.now();
    input.start();
  }, [input.start, target, a4]);

  const finish = useCallback(async () => {
    input.stop();
    if (saved.current || !stats.current) return;
    saved.current = true;
    const s = stats.current.summary();
    const row = await saveSession({
      startedAt: startedAt.current,
      endedAt: Date.now(),
      durationSec: (Date.now() - startedAt.current) / 1000,
      mode: 'learn',
      module: 'vocal-academy',
      activity: 'pitch',
      metrics: {
        voicedSec: s.voicedSec,
        targetMidi: s.targetMidi,
        withinTolerancePct: s.withinTolerancePct,
        toleranceCents: s.toleranceCents,
        meanAbsCents: s.meanAbsCents,
        steadinessCents: s.steadinessCents,
        lowestMidi: s.lowestMidi,
        highestMidi: s.highestMidi,
        a4,
        source,
      },
    }).catch(() => null);
    if (row) {
      notifySaved();
      toast('Saved to your practice log');
    }
  }, [input.stop, a4, source, toast, notifySaved]);

  // Save if the user navigates away while listening.
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => () => void finishRef.current(), []);

  // Safety: if pain or hoarseness is reported while listening, stop at once.
  useEffect(() => {
    if (!vocalAllowed && (input.status === 'listening' || input.status === 'starting')) void finishRef.current();
  }, [vocalAllowed, input.status]);

  const playTarget = () => {
    if (target !== null) audioEngine.playNote('piano', target, { a4, durationSec: 1.6 }).catch(() => {});
  };

  const fmtMidi = (m: number | null) => (m === null ? '—' : midiToName(m).label);

  return (
    <section className="view" aria-labelledby="pitch-title">
      <header className="view-head">
        <h1 id="pitch-title">Voice</h1>
        <p className="lede">{voiceLede(vocalAllowed)}</p>
      </header>

      <VoiceCheckIn />

      <div className="card readout" aria-live="off">
        <div className="note-big" data-empty={!readout}>
          {readout ? readout.label : listening ? '·' : '—'}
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
            <span>{listening ? 'Listening…' : 'Press start when you are ready'}</span>
          )}
        </div>
        <div className="meter" role="img" aria-label="Pitch deviation meter, minus 50 to plus 50 cents">
          <div className="meter-zone" style={{ left: `${50 - TOLERANCE}%`, width: `${2 * TOLERANCE}%` }} />
          <div className="meter-centre" />
          <div className="meter-marker" ref={marker} data-state="none" />
          <span className="meter-label left">−50¢</span>
          <span className="meter-label right">+50¢</span>
        </div>
        <p className="offset-text">
          {target === null
            ? 'Free singing — compared with the nearest note'
            : readout?.offset != null
              ? describeOffset(readout.offset)
              : `Target ${midiToName(target).label}`}
        </p>
      </div>

      <div className="card">
        <div className="row target-row">
          <label htmlFor="target">Target note</label>
          <div className="stepper">
            <button type="button" aria-label="Target one semitone lower" disabled={target === null || target <= TARGET_MIN} onClick={() => setTarget((t) => (t === null ? t : t - 1))}>
              −
            </button>
            <select
              id="target"
              value={target ?? ''}
              onChange={(e) => setTarget(e.target.value === '' ? null : Number(e.target.value))}
            >
              <option value="">Free (nearest note)</option>
              {Array.from({ length: TARGET_MAX - TARGET_MIN + 1 }, (_, i) => TARGET_MIN + i).map((m) => (
                <option key={m} value={m}>
                  {midiToName(m).label}
                </option>
              ))}
            </select>
            <button type="button" aria-label="Target one semitone higher" disabled={target === null || target >= TARGET_MAX} onClick={() => setTarget((t) => (t === null ? t : t + 1))}>
              +
            </button>
          </div>
          <button type="button" className="ghost-btn" onClick={playTarget} disabled={target === null}>
            Hear it
          </button>
        </div>
        <canvas ref={canvas} className="trace" aria-label="Scrolling graph of your pitch over the last 8 seconds" role="img" />
        <dl className="stats">
          <div>
            <dt>Voiced</dt>
            <dd>{formatDuration(live.voiced)}</dd>
          </div>
          <div>
            <dt>Within ±{TOLERANCE}¢</dt>
            <dd>{live.within === null ? '—' : `${Math.round(live.within)}%`}</dd>
          </div>
          <div title="How much the pitch moves within one second. Vibrato and slides raise it — that is fine.">
            <dt>Steadiness</dt>
            <dd>{live.steadiness === null ? '—' : `±${Math.round(live.steadiness)}¢`}</dd>
          </div>
          <div>
            <dt>Range</dt>
            <dd>
              {live.low === null ? '—' : `${fmtMidi(live.low)}–${fmtMidi(live.high)}`}
            </dd>
          </div>
        </dl>
      </div>

      {vocalAllowed || input.status === 'listening' ? (
        <MicGate status={input.status} error={input.error} source={source} onStart={start} onStop={finish} startLabel="Start listening" />
      ) : (
        <div className="mic-gate">
          <button type="button" className="primary-btn" disabled>
            Vocal practice paused
          </button>
        </div>
      )}
      <ValidationNote />
      <p className="care">Sing gently. If anything feels strained, tight or painful, stop and update your voice check-in.</p>
    </section>
  );
}
