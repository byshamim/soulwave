// Vocal safety gate — a hard rule that sits *above* the adaptive engine.
//
//  • Reported pain or hoarseness PAUSES all vocal exercises: singing, humming,
//    lip trills, straw / SOVT work, toning, chanting and mantra singing alike.
//    The app does not suggest any replacement vocal exercise.
//  • Non-vocal practice (guitar, rhythm by tapping, listening, theory) stays available.
//  • The pause lifts only when the person reports a comfortable (or tired but
//    pain-free) voice in a new check-in. It never lifts by itself.
//  • A persistent report triggers advice to see a doctor (ENT) or voice therapist.
// This is a self-report rule, not a diagnosis.
import type { Activity, CheckIn, VoiceComfort } from '../db/db';

/** Days of continuous pain/hoarseness reports after which professional advice is emphasised. */
export const PERSISTENT_REPORT_DAYS = 14;

export interface VocalSafetyState {
  latest: CheckIn | null;
  /** True when vocal exercises must not be offered or started. */
  vocalPaused: boolean;
  reason: Extract<VoiceComfort, 'hoarse' | 'pain'> | null;
  /** Start of the current unbroken run of pain/hoarseness reports. */
  since: number | null;
  /** Calendar days spanned by that run (1 = reported today only). */
  daysReported: number;
  /** Emphasise seeing a professional (persistent report). */
  seekProfessional: boolean;
  /** Voice reported as tired: vocal work allowed, the engine should keep it light. */
  lightDay: boolean;
}

const PAUSING: VoiceComfort[] = ['hoarse', 'pain'];

/** Activities known not to use the voice. Everything else is vocal by default, so a new id is gated. */
export const NON_VOCAL: readonly Activity[] = ['tuner', 'metronome'];

/** Activities that use the singing/speaking voice (default: yes). */
export function isVocalActivity(activity: Activity): boolean {
  return !NON_VOCAL.includes(activity);
}

function dayIndex(ms: number): number {
  const d = new Date(ms);
  return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() / 86400000);
}

/** `checkIns` in any order. */
export function vocalSafety(checkIns: CheckIn[]): VocalSafetyState {
  const sorted = [...checkIns].sort((a, b) => b.at - a.at); // newest first
  const latest = sorted[0] ?? null;
  if (!latest || !PAUSING.includes(latest.voiceComfort)) {
    return {
      latest,
      vocalPaused: false,
      reason: null,
      since: null,
      daysReported: 0,
      seekProfessional: false,
      lightDay: latest?.voiceComfort === 'tired',
    };
  }
  // Walk back through the unbroken run of pausing reports.
  let since = latest.at;
  let reason: 'hoarse' | 'pain' = latest.voiceComfort as 'hoarse' | 'pain';
  for (const c of sorted) {
    if (!PAUSING.includes(c.voiceComfort)) break;
    since = c.at;
    if (c.voiceComfort === 'pain') reason = 'pain';
  }
  const daysReported = dayIndex(latest.at) - dayIndex(since) + 1;
  return {
    latest,
    vocalPaused: true,
    reason,
    since,
    daysReported,
    seekProfessional: daysReported >= PERSISTENT_REPORT_DAYS,
    lightDay: false,
  };
}

/** Gate used before starting any activity. */
export function canStart(activity: Activity, state: VocalSafetyState): boolean {
  return !(state.vocalPaused && isVocalActivity(activity));
}
