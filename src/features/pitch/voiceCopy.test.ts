import { describe, expect, it } from 'vitest';
import { BANNED_FEEDBACK } from '../../test/banned';
import { voiceLede } from './PitchView';

describe('Voice screen introduction', () => {
  it('names no vocal exercise (no humming) while the voice is paused', () => {
    expect(voiceLede(false).toLowerCase()).not.toMatch(BANNED_FEEDBACK);
    expect(voiceLede(false)).toMatch(/paused/i);
  });
  it('invites singing when the voice is fine', () => {
    expect(voiceLede(true)).toMatch(/sing/i);
  });
});
