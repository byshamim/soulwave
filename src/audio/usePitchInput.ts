// React hook connecting the audio engine to frame analysis + tracking.
// High-rate data lives in refs/listeners, not React state, so the UI can
// draw at display rate without re-rendering the component tree.
import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine, MicrophoneError, type InputSession, type InputSource, type TestSignalFactory } from './engine';
import { FrameAnalyzer, type DetectorProfile, type FrameAnalysis } from './pitch/detector';
import { PitchTracker, type TrackedPitch } from './pitch/tracker';
import { SessionSlot } from './sessionSlot';

export interface LiveFrame {
  /** Audio clock time, seconds */
  t: number;
  /** Duration represented by this frame (hop), seconds */
  dt: number;
  analysis: FrameAnalysis;
  tracked: TrackedPitch;
}

export type InputStatus = 'idle' | 'starting' | 'listening' | 'error';

export function usePitchInput(profile: DetectorProfile, source: InputSource, testSignal?: TestSignalFactory) {
  const testSignalRef = useRef(testSignal);
  testSignalRef.current = testSignal;
  const [status, setStatus] = useState<InputStatus>('idle');
  const [error, setError] = useState<{ message: string; kind: string } | null>(null);
  const latest = useRef<LiveFrame | null>(null);
  const listeners = useRef(new Set<(f: LiveFrame) => void>());
  const slot = useRef(new SessionSlot<InputSession>());

  const stop = useCallback(() => {
    slot.current.close();
    latest.current = null;
    setStatus((s) => (s === 'error' ? s : 'idle'));
  }, []);

  /** Resolves true when listening started, false on error. */
  const start = useCallback(async (): Promise<boolean> => {
    if (slot.current.session) return true;
    setError(null);
    setStatus('starting');
    const analyzer = new FrameAnalyzer(profile);
    const tracker = new PitchTracker();
    try {
      const opened = await slot.current.open(() => audioEngine.startInput({
        profile,
        source,
        testSignal: testSignalRef.current,
        onFrame: ({ time, samples, sampleRate }) => {
          const analysis = analyzer.analyze(samples, sampleRate);
          const frame: LiveFrame = {
            t: time,
            dt: profile.hopSize / sampleRate,
            analysis,
            tracked: tracker.push(analysis),
          };
          latest.current = frame;
          listeners.current.forEach((l) => l(frame));
        },
      }));
      if (!opened) {
        setStatus('idle'); // stopped while the microphone was opening
        return false;
      }
      setStatus('listening');
      return true;
    } catch (e) {
      const err = e instanceof MicrophoneError ? e : new MicrophoneError('Audio could not be started.', 'other');
      setError({ message: err.message, kind: err.kind });
      setStatus('error');
      return false;
    }
  }, [profile, source]);

  const subscribe = useCallback((fn: (f: LiveFrame) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  // Stop the microphone when leaving the screen or when the source changes.
  useEffect(() => () => stop(), [stop, source, profile]);

  return { status, error, latest, subscribe, start, stop };
}
