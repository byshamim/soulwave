// When does a Listen & Repeat attempt end? Pure, so it is tested without audio.

/** Silence kept after the reference before listening starts (room decay / leakage guard), seconds. */
export const LEAK_GUARD_SEC = 0.25;
/** Larger reported output latencies are treated as bogus. */
const MAX_OUTPUT_LATENCY_SEC = 0.2;

export const LISTEN = { maxSec: 6, enoughVoicedSec: 2.2, endSilenceSec: 0.6, minVoicedSec: 0.5 } as const;

export interface ListenState {
  start: number;
  onset: number | null;
  voiced: number;
  lastVoiced: number;
}

export const startListen = (start: number): ListenState => ({ start, onset: null, voiced: 0, lastVoiced: 0 });

/** Next state for one frame, or null if the frame is from before listening started. */
export function listenStep(s: ListenState, f: { t: number; dt: number; freq: number | null }): { state: ListenState; done: boolean } | null {
  if (f.t < s.start) return null;
  const state = f.freq ? { ...s, onset: s.onset ?? f.t, voiced: s.voiced + f.dt, lastVoiced: f.t } : s;
  const done =
    f.t - state.start >= LISTEN.maxSec ||
    state.voiced >= LISTEN.enoughVoicedSec ||
    (state.onset !== null && state.voiced >= LISTEN.minVoicedSec && f.t - state.lastVoiced >= LISTEN.endSilenceSec);
  return { state, done };
}

/** Seconds to wait after scheduling the reference before opening the ear: the note, its output latency, the room. */
export function listenDelaySec(endsAt: number, now: number, outputLatency: number | undefined): number {
  return Math.max(0, endsAt - now) + LEAK_GUARD_SEC + Math.min(Math.max(outputLatency ?? 0, 0), MAX_OUTPUT_LATENCY_SEC);
}
