// A deterministic "simulated student" for the test input (Settings → Test tone,
// or ?source=test). It answers each reference with a scripted, voice-like sung
// note so the whole Listen & Repeat loop — playback, capture, analysis,
// feedback, adaptation, storage — can be checked without singing.
// It is a test fixture: it says nothing about real voices.
import { midiToFreq } from '../music/notes';
import type { TestSignalFactory } from '../audio/engine';
import { buzzSource } from '../audio/testVoice';

export interface ScriptedResponse {
  /** Semitones away from the target (12 = octave up). */
  semitones?: number;
  cents: number;
  /** Start this many cents away and glide in over 0.2 s. */
  scoopCents?: number;
  /** Sing nothing (tests the "didn't hear you" path). */
  silent?: boolean;
  durationSec?: number;
}

/** Cycles through common situations: flat → good → scoop → octave → wrong note → good … */
export const SIMULATED_SCRIPT: ScriptedResponse[] = [
  { cents: -28 },
  { cents: 4 },
  { cents: 3, scoopCents: -160 },
  { semitones: 12, cents: 2 },
  { semitones: -2, cents: 10 },
  { cents: 6 },
  { cents: -9 },
  { cents: 2 },
  { cents: 38 },
  { cents: 5, durationSec: 0.3 },
  { cents: 1 },
];

export interface SimulatedStudent {
  factory: TestSignalFactory;
  /** Sing a response to `targetMidi` now (after a short reaction time). */
  respond(targetMidi: number, a4: number): ScriptedResponse;
}

export function createSimulatedStudent(): SimulatedStudent {
  let ctx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  let env: GainNode | null = null;
  let turn = 0;

  const factory: TestSignalFactory = (c) => {
    ctx = c;
    const src = buzzSource(c, { lowpassHz: 1800, vibratoCents: 15, monitorGain: 0.08 });
    osc = src.osc;
    env = src.env;
    osc.start();
    return {
      output: src.env,
      stop: () => {
        src.stop();
        osc = env = ctx = null;
      },
    };
  };

  const respond = (targetMidi: number, a4: number): ScriptedResponse => {
    const r = SIMULATED_SCRIPT[turn++ % SIMULATED_SCRIPT.length];
    if (!ctx || !osc || !env || r.silent) return r;
    const t = ctx.currentTime + 0.35;
    const dur = r.durationSec ?? 2.1;
    const f = midiToFreq(targetMidi + (r.semitones ?? 0) + r.cents / 100, a4);
    const f0 = r.scoopCents ? f * Math.pow(2, r.scoopCents / 1200) : f;
    osc.frequency.cancelScheduledValues(t);
    osc.frequency.setValueAtTime(f0, t);
    if (r.scoopCents) osc.frequency.exponentialRampToValueAtTime(f, t + 0.2);
    env.gain.cancelScheduledValues(t);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.5, t + 0.06);
    env.gain.setValueAtTime(0.5, t + dur - 0.1);
    env.gain.linearRampToValueAtTime(0, t + dur);
    return r;
  };

  return { factory, respond };
}
