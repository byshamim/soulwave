// Listen & Repeat (Mode A) — the first interactive-teacher vertical slice.
// Explain → Demonstrate (piano/guitar reference) → Listen (microphone, after the
// reference has stopped) → Analyse → Correct (feedback) → Repeat → Adapt.
// The reference and the student's voice never overlap in time, so playback
// leakage into the microphone is avoided by design rather than cancelled.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine, type PlayingNote } from '../../audio/engine';
import { VOICE_PROFILE } from '../../audio/pitch/detector';
import { usePitchInput, type LiveFrame } from '../../audio/usePitchInput';
import type { InstrumentId } from '../../audio/instruments/synth';
import { freqToMidi, midiToName } from '../../music/notes';
import { addAttempt, getSetting, listSessions, saveSession, setSetting } from '../../db/sessions';
import { canStart } from '../../safety/vocalSafety';
import { useAnimationFrame, useApp } from '../../ui/app-context';
import { MicGate } from '../../ui/MicGate';
import { VoiceCheckIn } from '../../ui/VoiceCheckIn';
import { analyzeAttempt, type AttemptAnalysis, type PitchSample } from '../../lesson/analysis';
import { feedbackFor, type Feedback } from '../../lesson/feedback';
import { clampRange, createAdaptive, LEVELS, nextStep, type AdaptiveState, type Decision } from '../../lesson/adaptive';
import { createSimulatedStudent } from '../../lesson/simulatedStudent';
import { lessonSessionRow } from '../../lesson/sessionRow';
import { listenDelaySec, listenStep, startListen } from '../../lesson/listen';
import { AttemptTrace } from './AttemptTrace';
import { MiniKeyboard } from './MiniKeyboard';

export { LESSON_ID } from '../../lesson/sessionRow';
import { LESSON_ID } from '../../lesson/sessionRow';
import { ValidationNote } from '../../ui/ValidationNote';
const SETTINGS_KEY = 'lesson.listenRepeat';
const REFERENCE_SEC = 1.6;
const DEFAULT_RANGE = { low: 57, high: 69 }; // A3–A4: a cautious starting span; adjust freely

interface Prefs {
  low: number;
  high: number;
  level: number;
  instrument: InstrumentId;
  closeMic: boolean;
}

type Phase = 'setup' | 'demo' | 'listen' | 'feedback';

interface TrialResult {
  analysis: AttemptAnalysis;
  feedback: Feedback;
  decision: Decision;
  next: AdaptiveState;
}

const label = (m: number) => midiToName(m).label;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

export function ListenRepeatView() {
  const { a4, source, toast, notifySaved, safety } = useApp();
  const vocalAllowed = canStart('listen-repeat', safety);
  const sim = useMemo(() => createSimulatedStudent(), []);
  const input = usePitchInput(VOICE_PROFILE, source, source === 'test' ? sim.factory : undefined);

  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_RANGE, level: 0, instrument: 'piano', closeMic: false });
  const [rangeOrigin, setRangeOrigin] = useState<'saved' | 'measured' | 'default'>('default');
  const [startNote, setStartNote] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('setup');
  const [state, setState] = useState<AdaptiveState | null>(null);
  const [result, setResult] = useState<TrialResult | null>(null);
  const [counts, setCounts] = useState({ attempts: 0, scored: 0, passed: 0 });
  const [usedInstrument, setUsedInstrument] = useState<InstrumentId>('piano');

  const gen = useRef(0); // bumps to cancel in-flight trials
  const capture = useRef<PitchSample[] | null>(null);
  const listen = useRef(startListen(0));
  const playing = useRef<PlayingNote | null>(null);
  const session = useRef({ key: '', startedAt: 0, absErrors: [] as number[] });
  const stateRef = useRef(state);
  stateRef.current = state;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const countsRef = useRef(counts);
  countsRef.current = counts;
  const resultRef = useRef(result);
  resultRef.current = result;
  /** Serialises log writes so a later checkpoint never lands before an earlier one. */
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const marker = useRef<HTMLDivElement>(null);
  const liveNote = useRef<HTMLSpanElement>(null);

  // Load saved preferences, else derive a starting range from measured voice sessions.
  useEffect(() => {
    (async () => {
      const saved = await getSetting<Prefs | null>(SETTINGS_KEY, null);
      if (saved) {
        const level = Math.min(Math.max(0, Math.trunc(saved.level) || 0), LEVELS.length - 1);
        setPrefs({ ...saved, level, ...clampRange(saved.low, saved.high) });
        setRangeOrigin('saved');
        return;
      }
      const voice = (await listSessions(60)).filter((s) => s.activity === 'pitch');
      const lows = voice.map((s) => s.metrics.lowestMidi).filter((v): v is number => typeof v === 'number');
      const highs = voice.map((s) => s.metrics.highestMidi).filter((v): v is number => typeof v === 'number');
      if (lows.length && highs.length) {
        // Stay two semitones inside the extremes you have actually sung.
        const low = Math.min(...lows) + 2;
        const high = Math.max(...highs) - 2;
        if (high - low >= 5) {
          setPrefs((p) => ({ ...p, low, high }));
          setRangeOrigin('measured');
        }
      }
    })().catch(() => {});
  }, []);

  const savePrefs = useCallback((p: Prefs) => {
    setPrefs(p);
    setSetting(SETTINGS_KEY, p).catch(() => {});
  }, []);

  /** Writes (or rewrites) this lesson's log row. Resolves to the saved row, or null. */
  const saveLessonRow = useCallback(
    (levelIndex: number) => {
      const c = countsRef.current;
      const p = prefsRef.current;
      if (!session.current.key || c.attempts === 0) return Promise.resolve(null);
      const row = lessonSessionRow({
        key: session.current.key,
        startedAt: session.current.startedAt,
        now: Date.now(),
        counts: c,
        levelIndex,
        toleranceCents: LEVELS[levelIndex].toleranceCents,
        absErrors: [...session.current.absErrors],
        instrument: p.instrument,
        low: p.low,
        high: p.high,
        a4,
        source,
      });
      const write = saving.current.then(() => saveSession(row)).catch(() => null);
      saving.current = write;
      return write;
    },
    [a4, source],
  );

  // ---- One trial: demonstrate → listen → analyse ------------------------------------------
  const endListen = useCallback(() => {
    const cap = capture.current;
    const st = stateRef.current;
    if (!cap || !st) return;
    capture.current = null;
    const tol = LEVELS[st.level].toleranceCents;
    const analysis = analyzeAttempt(cap, st.target, a4, tol);
    const feedback = feedbackFor(analysis);
    const { state: next, decision } = nextStep(st, analysis);
    const scored = decision.kind !== 'try-again';
    setResult({ analysis, feedback, decision, next });
    resultRef.current = { analysis, feedback, decision, next };
    const c = countsRef.current;
    countsRef.current = { attempts: c.attempts + 1, scored: c.scored + (scored ? 1 : 0), passed: c.passed + (analysis.passed ? 1 : 0) };
    setCounts(countsRef.current);
    if (scored && analysis.medianCents !== null && analysis.octaveOffset === 0) session.current.absErrors.push(Math.abs(analysis.medianCents));
    setPhase('feedback');
    addAttempt({
      lessonId: LESSON_ID,
      module: 'vocal-academy',
      sessionKey: session.current.key,
      instrument: usedInstrumentRef.current,
      targetMidi: st.target,
      a4,
      level: st.level,
      toleranceCents: tol,
      passed: analysis.passed,
      feedback: feedback.primary,
      issues: analysis.issues,
      medianCents: analysis.medianCents,
      spreadCents: analysis.spreadCents,
      settleSec: analysis.settleSec,
      voicedSec: analysis.voicedSec,
      octaveOffset: analysis.octaveOffset,
      decision: decision.kind,
    }).catch(() => {});
    void saveLessonRow(next.level); // checkpoint: survives the app being closed mid-lesson
    setSetting(SETTINGS_KEY, { ...prefsRef.current, level: next.level }).catch(() => {}); // and the level
    // Render the next reference while the learner reads the feedback, so it starts without delay.
    audioEngine.prefetchNote(prefsRef.current.instrument, decision.target, { a4, durationSec: REFERENCE_SEC }).catch(() => {});
  }, [a4, saveLessonRow]);
  const usedInstrumentRef = useRef(usedInstrument);
  usedInstrumentRef.current = usedInstrument;

  useEffect(
    () =>
      input.subscribe((f: LiveFrame) => {
        const cap = capture.current;
        if (!cap) return;
        const freq = f.tracked.rawFreq;
        const step = listenStep(listen.current, { t: f.t, dt: f.dt, freq });
        if (!step) return;
        cap.push({ t: f.t, freq });
        listen.current = step.state;
        if (step.done) endListen();
      }),
    [input.subscribe, endListen],
  );

  const playReference = useCallback(
    async (midi: number) => {
      playing.current?.stop();
      const note = await audioEngine.playNote(prefsRef.current.instrument, midi, { a4, durationSec: REFERENCE_SEC });
      playing.current = note;
      setUsedInstrument(note.instrument);
      return note;
    },
    [a4],
  );

  const runTrial = useCallback(
    async (st: AdaptiveState) => {
      const my = ++gen.current;
      capture.current = null;
      setState(st);
      stateRef.current = st;
      setResult(null);
      setPhase('demo');
      const closeMic = prefsRef.current.closeMic;
      if (closeMic) input.stop();
      const note = await playReference(st.target);
      await sleep(listenDelaySec(note.endsAt, audioEngine.now(), audioEngine.outputLatency()) * 1000);
      if (gen.current !== my) return;
      if (closeMic && !(await input.start())) {
        void finishRef.current(); // mic did not reopen: end and save instead of waiting forever
        return;
      }
      if (gen.current !== my) return;
      listen.current = startListen(audioEngine.now());
      capture.current = [];
      setPhase('listen');
      if (source === 'test') sim.respond(st.target, a4);
    },
    [input.start, input.stop, playReference, source, sim, a4],
  );

  const begin = useCallback(async () => {
    session.current = { key: crypto.randomUUID(), startedAt: Date.now(), absErrors: [] };
    setCounts({ attempts: 0, scored: 0, passed: 0 });
    if (!(await input.start())) return;
    const p = prefsRef.current;
    await runTrial(createAdaptive(p.low, p.high, p.level, startNote ?? undefined));
  }, [input.start, runTrial, startNote]);

  const finish = useCallback(async () => {
    gen.current++;
    capture.current = null;
    playing.current?.stop();
    input.stop();
    const st = stateRef.current;
    // On the feedback screen the adaptive decision (e.g. a level-up) is already made: keep it.
    const level = resultRef.current?.next.level ?? st?.level;
    setPhase('setup');
    setResult(null);
    setState(null);
    if (level === undefined || !session.current.key) return;
    savePrefs({ ...prefsRef.current, level });
    const pending = saveLessonRow(level); // builds the row now, before the key is cleared
    session.current.key = ''; // a second finish (unmount + safety pause) then does nothing
    const row = await pending;
    if (row) {
      notifySaved();
      toast('Lesson saved to your practice log');
    }
  }, [input.stop, savePrefs, saveLessonRow, notifySaved, toast]);

  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => () => void finishRef.current(), []);

  // Safety: a pain/hoarseness check-in during the lesson ends it immediately.
  useEffect(() => {
    if (!vocalAllowed && phase !== 'setup') void finishRef.current();
  }, [vocalAllowed, phase]);

  // Live pitch marker while listening (±100 cents around the target).
  useAnimationFrame(() => {
    const f = input.latest.current;
    const st = stateRef.current;
    const freq = capture.current ? (f?.tracked.freq ?? null) : null;
    if (!marker.current || !st) return;
    if (!freq) {
      marker.current.dataset.state = 'none';
      if (liveNote.current) liveNote.current.textContent = '';
      return;
    }
    const cents = (freqToMidi(freq, a4) - st.target) * 100;
    const clamped = Math.max(-100, Math.min(100, cents));
    marker.current.style.left = `${50 + clamped / 2}%`;
    marker.current.dataset.state = Math.abs(cents) <= LEVELS[st.level].toleranceCents ? 'in' : 'out';
    if (liveNote.current) liveNote.current.textContent = label(freqToMidi(freq, a4));
  }, phase === 'listen');

  const tol = state ? LEVELS[state.level].toleranceCents : LEVELS[prefs.level].toleranceCents;
  const range = (lo: number, hi: number) => savePrefs({ ...prefs, ...clampRange(lo, hi) });
  const active = phase !== 'setup';
  const target = state?.target ?? null;

  return (
    <section className="view" aria-labelledby="lesson-title">
      <header className="view-head">
        <h1 id="lesson-title">Listen &amp; Repeat</h1>
        <p className="lede">Hear a note, sing it back. Soulwave measures your pitch, tells you what to adjust and chooses the next note.</p>
      </header>

      <VoiceCheckIn />

      {!active && (
        <>
          <div className="card">
            <ol className="steps">
              <li>Listen to a note on piano or guitar.</li>
              <li>When it stops, sing it back on “ah” or “oo” for about two seconds.</li>
              <li>Read the feedback. The next note adapts to how it went.</li>
            </ol>
          </div>

          <div className="card setup">
            <fieldset className="seg">
              <legend>Reference instrument</legend>
              {(['piano', 'guitar'] as InstrumentId[]).map((i) => (
                <button key={i} type="button" className={`chip ${prefs.instrument === i ? 'is-active' : ''}`} aria-pressed={prefs.instrument === i} onClick={() => savePrefs({ ...prefs, instrument: i })}>
                  {i === 'piano' ? 'Piano' : 'Guitar'}
                </button>
              ))}
            </fieldset>

            <div className="range-row">
              <span className="range-title">Comfortable range</span>
              <div className="stepper" aria-label="Lowest comfortable note">
                <button type="button" aria-label="Lowest note down" onClick={() => range(prefs.low - 1, prefs.high)} disabled={prefs.low <= 43}>−</button>
                <output>{label(prefs.low)}</output>
                <button type="button" aria-label="Lowest note up" onClick={() => range(prefs.low + 1, prefs.high)} disabled={prefs.high - prefs.low <= 2}>+</button>
              </div>
              <span className="muted">to</span>
              <div className="stepper" aria-label="Highest comfortable note">
                <button type="button" aria-label="Highest note down" onClick={() => range(prefs.low, prefs.high - 1)} disabled={prefs.high - prefs.low <= 2}>−</button>
                <output>{label(prefs.high)}</output>
                <button type="button" aria-label="Highest note up" onClick={() => range(prefs.low, prefs.high + 1)} disabled={prefs.high >= 84}>+</button>
              </div>
            </div>
            <p className="hint left">
              {rangeOrigin === 'measured'
                ? 'Suggested from the notes you held in Voice sessions (2 semitones inside your extremes).'
                : rangeOrigin === 'saved'
                  ? 'Your saved range. Notes should feel easy — narrow it if any feel effortful.'
                  : 'A cautious default. Choose notes that feel easy to sing; you can change this any time.'}
            </p>

            <MiniKeyboard
              low={prefs.low}
              high={prefs.high}
              selected={startNote ?? Math.round((prefs.low + prefs.high) / 2)}
              onPress={(m) => {
                setStartNote(m);
                playReference(m).catch(() => {});
              }}
            />
            <p className="hint left">
              Starting note <strong>{label(startNote !== null && startNote >= prefs.low && startNote <= prefs.high ? startNote : Math.round((prefs.low + prefs.high) / 2))}</strong> — tap a key to hear it and start there.
            </p>

            <p className="level-line">
              Level {prefs.level + 1} of {LEVELS.length} · aim within ±{LEVELS[prefs.level].toleranceCents}¢
              {prefs.level > 0 && (
                <button type="button" className="link-btn" onClick={() => savePrefs({ ...prefs, level: 0 })}>
                  Start from level 1
                </button>
              )}
            </p>

            <label className="check-row small">
              <input type="checkbox" checked={prefs.closeMic} onChange={(e) => savePrefs({ ...prefs, closeMic: e.target.checked })} />
              Close the microphone while the reference plays (try this if the reference sounds quiet on iPhone)
            </label>
          </div>
        </>
      )}

      {active && state && (
        <div className="card lesson-stage" data-phase={phase}>
          <div className="lesson-meta muted small">
            <span>Level {state.level + 1} · ±{tol}¢</span>
            <span>
              Note {counts.attempts + (phase === 'feedback' ? 0 : 1)} · {counts.passed} matched
            </span>
          </div>
          <div className="note-big">{label(state.target)}</div>
          <ol className="phase-steps" aria-label="Lesson steps">
            <li data-on={phase === 'demo'}>Listen</li>
            <li data-on={phase === 'listen'}>Sing</li>
            <li data-on={phase === 'feedback'}>Feedback</li>
          </ol>
          <p className="phase-text" aria-live="polite">
            {phase === 'demo' && `Listen to ${label(state.target)} on ${usedInstrument}…`}
            {phase === 'listen' && `Your turn — sing ${label(state.target)} now.`}
            {phase === 'feedback' && result && result.feedback.headline}
          </p>

          {phase === 'listen' && (
            <>
              <div className="meter" role="img" aria-label="Your pitch compared with the target, minus 100 to plus 100 cents">
                <div className="meter-zone" style={{ left: `${50 - tol / 2}%`, width: `${tol}%` }} />
                <div className="meter-centre" />
                <div className="meter-marker" ref={marker} data-state="none" />
                <span className="meter-label left">−1 st</span>
                <span className="meter-label right">+1 st</span>
              </div>
              <p className="offset-text">
                Hearing: <span ref={liveNote} />
              </p>
              <div className="row center">
                <button type="button" className="ghost-btn" onClick={endListen}>
                  I’m done
                </button>
              </div>
            </>
          )}

          {phase === 'feedback' && result && (
            <div className={`feedback tone-${result.feedback.tone}`}>
              <p className="feedback-detail">{result.feedback.detail}</p>
              {result.feedback.tip && <p className="feedback-tip">{result.feedback.tip}</p>}
              <AttemptTrace analysis={result.analysis} />
              <ul className="evidence" aria-label="Measurements">
                {result.feedback.evidence.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              {result.decision.rangeHint && <p className="feedback-tip">{result.decision.rangeHint}</p>}
              <p className="decision">{result.decision.message}</p>
              <div className="row center wrap">
                <button type="button" className="ghost-btn" onClick={() => target !== null && playReference(target).catch(() => {})}>
                  Hear {target !== null ? label(target) : 'it'} again
                </button>
                {result.decision.target !== state.target && (
                  <button type="button" className="ghost-btn" onClick={() => runTrial({ ...result.next, target: state.target })}>
                    Sing {label(state.target)} again
                  </button>
                )}
              </div>
              <button type="button" className="primary-btn" onClick={() => runTrial(result.next)}>
                {result.decision.target === state.target ? `Try ${label(state.target)} again` : `Next note: ${label(result.decision.target)}`}
              </button>
            </div>
          )}
        </div>
      )}

      {vocalAllowed || active ? (
        <MicGate status={input.status === 'error' ? 'error' : active ? 'listening' : 'idle'} error={input.error} source={source} onStart={begin} onStop={finish} startLabel="Start lesson" />
      ) : (
        <div className="mic-gate">
          <button type="button" className="primary-btn" disabled>
            Vocal practice paused
          </button>
        </div>
      )}
      <ValidationNote />
      <p className="care">Sing gently and only in the range that feels easy. If anything hurts or your voice turns hoarse, stop and update your voice check-in.</p>
    </section>
  );
}
