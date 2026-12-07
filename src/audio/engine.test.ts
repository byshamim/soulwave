// The engine against a fake Web Audio + fake iOS navigator.audioSession (no real audio in Node).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const node = () => ({ connect: (n: unknown) => n, disconnect() {} });
let buffers = 0;
let sources = 0;
class FakeCtx {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = node();
  audioWorklet = undefined;
  async resume() {}
  createBuffer(_c: number, len: number, sr: number) { buffers++; return { duration: len / sr, copyToChannel() {} }; }
  createBufferSource() { sources++; return { ...node(), buffer: null, start() {}, stop() {} }; }
  createGain() { return { ...node(), gain: { value: 1 } }; }
  createBiquadFilter() { return { ...node(), type: '', frequency: { value: 0 }, Q: { value: 0 } }; }
  createAnalyser() { return { ...node(), fftSize: 0, getFloatTimeDomainData() {} }; }
  createMediaStreamSource() { return node(); }
}

let session: { type: string };
let failMic = false;
async function engine() {
  vi.resetModules();
  return (await import('./engine')).audioEngine;
}
const profile = { id: 'voice', highpassHz: 70, windowSize: 2048, hopSize: 1024 } as never;
const openMic = (e: Awaited<ReturnType<typeof engine>>) => e.startInput({ profile, source: 'mic', onFrame() {} });

beforeEach(() => {
  buffers = sources = 0;
  failMic = false;
  session = { type: 'auto' };
  vi.stubGlobal('window', { AudioContext: FakeCtx, isSecureContext: true, setInterval: () => 1 });
  vi.stubGlobal('navigator', {
    audioSession: session,
    mediaDevices: {
      getUserMedia: async () => {
        if (failMic) throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
        return { getTracks: () => [{ stop() {} }] };
      },
    },
  });
});

describe('iOS audio session', () => {
  it('uses play-and-record while a microphone is open', async () => {
    const e = await engine();
    await openMic(e);
    expect(session.type).toBe('play-and-record');
  });

  it('stays play-and-record until the last of two microphones closes, then playback', async () => {
    const e = await engine();
    const a = await openMic(e);
    const b = await openMic(e);
    a.stop();
    expect(session.type).toBe('play-and-record');
    b.stop();
    expect(session.type).toBe('playback');
  });

  it('sets playback on resume when no microphone is open (silent switch must not mute output)', async () => {
    const e = await engine();
    await e.resume();
    expect(session.type).toBe('playback');
  });

  it('does not switch to playback on resume while a microphone is open', async () => {
    const e = await engine();
    await openMic(e);
    await e.resume();
    expect(session.type).toBe('play-and-record');
  });

  it('releases the microphone count when access is refused', async () => {
    const e = await engine();
    failMic = true;
    await expect(openMic(e)).rejects.toThrow(/not allowed/);
    failMic = false;
    (await openMic(e)).stop();
    expect(session.type).toBe('playback'); // a leaked count would leave play-and-record
  });
});

describe('microphone cleanup on a failed start', () => {
  it('stops the tracks and releases the session when the audio graph fails after the mic opened', async () => {
    const e = await engine();
    let trackStopped = false;
    vi.stubGlobal('navigator', { audioSession: session, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => (trackStopped = true) }] }) } });
    const proto = FakeCtx.prototype as unknown as { createMediaStreamSource: () => never };
    const original = proto.createMediaStreamSource;
    proto.createMediaStreamSource = () => { throw new Error('sample-rate mismatch'); };
    try {
      await expect(openMic(e)).rejects.toThrow();
    } finally {
      proto.createMediaStreamSource = original;
    }
    expect(trackStopped).toBe(true);
    expect(session.type).toBe('playback');
  });
});

describe('note cache', () => {
  it('prefetch renders a note without playing it; playing it later reuses the render', async () => {
    const e = await engine();
    await e.prefetchNote('piano', 60, { durationSec: 0.1 });
    expect(buffers).toBe(1);
    expect(sources).toBe(0);
    await e.playNote('piano', 60, { durationSec: 0.1 });
    expect(buffers).toBe(1);
    expect(sources).toBe(1);
  });

  it('keeps at most 24 notes and evicts the oldest first', async () => {
    const e = await engine();
    for (let m = 40; m < 70; m++) await e.playNote('piano', m, { durationSec: 0.05 });
    expect(buffers).toBe(30);
    await e.playNote('piano', 69, { durationSec: 0.05 }); // newest: still cached
    expect(buffers).toBe(30);
    await e.playNote('piano', 40, { durationSec: 0.05 }); // oldest: evicted, rendered again
    expect(buffers).toBe(31);
  });
});
