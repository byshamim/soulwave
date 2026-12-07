import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Every screen that shows an audio measurement says it is not yet validated on real recordings
// (docs/AUDIO_VALIDATION_REPORT.md). Remove a screen from this list only after its L3 gate passes.
const MEASURING_SCREENS = ['features/pitch/PitchView.tsx', 'features/lesson/ListenRepeatView.tsx', 'features/tuner/TunerView.tsx'];

describe('"not yet validated on real recordings" label', () => {
  it.each(MEASURING_SCREENS)('%s shows the validation note', (file) => {
    expect(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).toMatch(/<ValidationNote\b/);
  });

  it('says so in plain words', async () => {
    const { VALIDATION_NOTE } = await import('./ValidationNote');
    expect(VALIDATION_NOTE).toMatch(/not yet validated on real recordings/);
  });
});
