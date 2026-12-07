import { describe, expect, it } from 'vitest';
import { SessionSlot } from './sessionSlot';

const fake = () => {
  const s = { stopped: false, stop() { s.stopped = true; } };
  return s;
};
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

describe('input session slot', () => {
  it('keeps the session that opened', async () => {
    const slot = new SessionSlot<ReturnType<typeof fake>>();
    const s = fake();
    expect(await slot.open(async () => s)).toBe(true);
    expect(slot.session).toBe(s);
    slot.close();
    expect(s.stopped).toBe(true);
    expect(slot.session).toBeNull();
  });

  it('closes a session that finishes opening after stop was pressed (mic must not stay live)', async () => {
    const slot = new SessionSlot<ReturnType<typeof fake>>();
    const s = fake();
    const d = deferred<ReturnType<typeof fake>>();
    const opening = slot.open(() => d.promise);
    slot.close(); // Stop / leaving the screen while getUserMedia is pending
    d.resolve(s);
    expect(await opening).toBe(false);
    expect(s.stopped).toBe(true);
    expect(slot.session).toBeNull();
  });

  it('passes start errors through and stays empty', async () => {
    const slot = new SessionSlot<ReturnType<typeof fake>>();
    await expect(slot.open(async () => { throw new Error('denied'); })).rejects.toThrow('denied');
    expect(slot.session).toBeNull();
  });
});
