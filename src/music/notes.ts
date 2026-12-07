// Pure music math. Everything here is unit-tested and free of browser APIs.

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;

export interface NoteReading {
  /** Fractional MIDI number, e.g. 69.12 */
  midi: number;
  /** Nearest whole MIDI note */
  nearestMidi: number;
  /** Deviation from the nearest note in cents, −50…+50 */
  cents: number;
  name: string;
  octave: number;
}

export function freqToMidi(freq: number, a4 = 440): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function midiToFreq(midi: number, a4 = 440): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

export function midiToName(midi: number): { name: string; octave: number; label: string } {
  const m = Math.round(midi);
  const name = NOTE_NAMES[((m % 12) + 12) % 12];
  const octave = Math.floor(m / 12) - 1;
  return { name, octave, label: `${name}${octave}` };
}

export function readNote(freq: number, a4 = 440): NoteReading {
  const midi = freqToMidi(freq, a4);
  const nearestMidi = Math.round(midi);
  const { name, octave } = midiToName(nearestMidi);
  return { midi, nearestMidi, cents: (midi - nearestMidi) * 100, name, octave };
}

/** Signed distance in cents from `freq` to a target MIDI note. */
export function centsFromTarget(freq: number, targetMidi: number, a4 = 440): number {
  return (freqToMidi(freq, a4) - targetMidi) * 100;
}

export interface GuitarString {
  midi: number;
  label: string;
  /** 6 = low E … 1 = high E */
  number: number;
}

/** Standard tuning E2 A2 D3 G3 B3 E4. */
export const STANDARD_TUNING: GuitarString[] = [
  { midi: 40, label: 'E2', number: 6 },
  { midi: 45, label: 'A2', number: 5 },
  { midi: 50, label: 'D3', number: 4 },
  { midi: 55, label: 'G3', number: 3 },
  { midi: 59, label: 'B3', number: 2 },
  { midi: 64, label: 'E4', number: 1 },
];

/** Closest open string to a detected frequency, with signed cents offset. */
export function nearestString(
  freq: number,
  tuning: GuitarString[] = STANDARD_TUNING,
  a4 = 440,
): { string: GuitarString; cents: number } {
  const midi = freqToMidi(freq, a4);
  let best = tuning[0];
  for (const s of tuning) if (Math.abs(midi - s.midi) < Math.abs(midi - best.midi)) best = s;
  return { string: best, cents: (midi - best.midi) * 100 };
}
