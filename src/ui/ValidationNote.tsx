/** Shown on every screen with audio measurements until its real-recording gate (VALIDATION_PLAN §2) passes. */
export const VALIDATION_NOTE = 'Pitch readings are tested with synthetic signals but not yet validated on real recordings.';

export function ValidationNote() {
  return <p className="hint">{VALIDATION_NOTE}</p>;
}
