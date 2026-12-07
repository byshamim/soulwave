// The single shared audio engine. Owns the AudioContext, the microphone stream,
// the frame-tap AudioWorklet and simple output voices (reference tones).
// Nothing here sends audio anywhere: frames go to in-page analysis only.
import type { DetectorProfile } from './pitch/detector';
import { midiToFreq } from '../music/notes';
import { GUITAR_MAX_MIDI, renderNote, type InstrumentId } from './instruments/synth';
import { buzzSource } from './testVoice';

/** A replacement input signal for `source: 'test'` (e.g. a simulated student). */
export type TestSignalFactory = (ctx: AudioContext) => { output: AudioNode; stop: () => void };

export interface PlayingNote {
  /** AudioContext time at which the note starts / has fully ended. */
  startsAt: number;
  endsAt: number;
  /** Instrument actually used (guitar falls back to piano above its range). */
  instrument: InstrumentId;
  stop(): void;
}

export type InputSource = 'mic' | 'test';

export interface AudioFrame {
  /** AudioContext time (seconds) at the end of the frame. */
  time: number;
  samples: Float32Array;
  sampleRate: number;
}

export interface InputSession {
  sampleRate: number;
  stop(): void;
}

export class MicrophoneError extends Error {
  constructor(
    message: string,
    readonly kind: 'denied' | 'not-found' | 'insecure' | 'unsupported' | 'other',
  ) {
    super(message);
  }
}

type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
interface NavigatorWithAudioSession extends Navigator {
  audioSession?: { type: AudioSessionType };
}

function setAudioSessionType(type: AudioSessionType): void {
  // Safari 16.4+: lets iOS route mic + playback properly. Ignored elsewhere.
  const nav = navigator as NavigatorWithAudioSession;
  try {
    if (nav.audioSession) nav.audioSession.type = type;
  } catch {
    /* not supported */
  }
}

interface NoteOptions {
  a4?: number;
  durationSec?: number;
}

/** ~24 × 1.6 s mono notes at 48 kHz ≈ 7 MB. */
const NOTE_CACHE_MAX = 24;

/** Guitar falls back to piano above its range. */
const resolveInstrument = (instrument: InstrumentId, midi: number): InstrumentId =>
  instrument === 'guitar' && midi > GUITAR_MAX_MIDI ? 'piano' : instrument;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private worklet: Promise<boolean> | null = null;

  /** Must first be called from a user gesture (tap/click) for iOS Safari. */
  context(): AudioContext {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor({ latencyHint: 'interactive' });
    }
    return this.ctx;
  }

  async resume(): Promise<AudioContext> {
    // iOS: with the default session the ringer (silent) switch mutes Web Audio. Ask for 'playback'
    // whenever output may start with the mic closed; while it is open 'play-and-record' stays.
    if (this.micOpen === 0) setAudioSessionType('playback');
    const ctx = this.context();
    if (ctx.state !== 'running') await ctx.resume();
    return ctx;
  }

  private loadWorklet(ctx: AudioContext): Promise<boolean> {
    if (!this.worklet) {
      this.worklet = ctx.audioWorklet
        ? ctx.audioWorklet
            .addModule(`${import.meta.env.BASE_URL}worklets/frame-tap.js`)
            .then(() => true)
            .catch(() => false)
        : Promise.resolve(false);
    }
    return this.worklet;
  }

  async startInput(opts: {
    profile: DetectorProfile;
    source: InputSource;
    onFrame: (f: AudioFrame) => void;
    testSignal?: TestSignalFactory;
  }): Promise<InputSession> {
    const { profile, source, onFrame } = opts;
    let stream: MediaStream | null = null;
    // Start resuming synchronously, while we are still inside the user's tap (iOS rule).
    const ready = this.resume();
    ready.catch(() => {}); // surfaced below when awaited

    if (source === 'mic') {
      if (!window.isSecureContext) {
        throw new MicrophoneError('The microphone needs a secure (https) connection.', 'insecure');
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new MicrophoneError('This browser does not support microphone access.', 'unsupported');
      }
      setAudioSessionType('play-and-record');
      this.micOpen++;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            // Voice processing distorts pitch & dynamics — ask the browser to turn it off.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1,
          },
        });
      } catch (e) {
        this.micOpen = Math.max(0, this.micOpen - 1);
        if (this.micOpen === 0) setAudioSessionType('playback');
        const name = (e as DOMException)?.name;
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          throw new MicrophoneError('Microphone access was not allowed.', 'denied');
        }
        if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          throw new MicrophoneError('No microphone was found.', 'not-found');
        }
        throw new MicrophoneError('The microphone could not be started.', 'other');
      }
    }

    const nodes: AudioNode[] = [];
    let stopTest: (() => void) | null = null;
    let pollTimer: number | null = null;
    /** Disconnects everything and releases the microphone. Used by stop() and on a failed start. */
    const teardown = () => {
      if (pollTimer !== null) clearInterval(pollTimer);
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* already disconnected */
        }
      }
      stopTest?.();
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
        this.micOpen = Math.max(0, this.micOpen - 1);
        if (this.micOpen === 0) setAudioSessionType('playback');
      }
    };

    try {
      const ctx = await ready;
      if (ctx.state !== 'running') await ctx.resume();

      let input: AudioNode;
      if (stream) {
        input = ctx.createMediaStreamSource(stream);
      } else {
        const test = opts.testSignal ? opts.testSignal(ctx) : createTestSignal(ctx, profile.id);
        input = test.output;
        stopTest = test.stop;
      }
      nodes.push(input);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = profile.highpassHz;
      hp.Q.value = 0.707;
      input.connect(hp);
      nodes.push(hp);

      const mute = ctx.createGain();
      mute.gain.value = 0;
      mute.connect(ctx.destination);
      nodes.push(mute);

      if (await this.loadWorklet(ctx)) {
        const tap = new AudioWorkletNode(ctx, 'frame-tap', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          processorOptions: { windowSize: profile.windowSize, hopSize: profile.hopSize },
        });
        tap.port.onmessage = (e: MessageEvent<{ time: number; samples: Float32Array }>) =>
          onFrame({ time: e.data.time, samples: e.data.samples, sampleRate: ctx.sampleRate });
        hp.connect(tap);
        tap.connect(mute); // keeps the node pulled by the graph; outputs silence
        nodes.push(tap);
      } else {
        // Fallback for browsers without AudioWorklet: poll an AnalyserNode.
        const analyser = ctx.createAnalyser();
        analyser.fftSize = profile.windowSize;
        hp.connect(analyser);
        analyser.connect(mute);
        nodes.push(analyser);
        const buf = new Float32Array(profile.windowSize);
        pollTimer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(buf);
          onFrame({ time: ctx.currentTime, samples: buf.slice(), sampleRate: ctx.sampleRate });
        }, (1000 * profile.hopSize) / ctx.sampleRate);
      }

      return { sampleRate: ctx.sampleRate, stop: teardown };
    } catch (e) {
      teardown(); // e.g. the graph failed after the mic opened: never leave the mic live
      throw e;
    }
  }

  private noteCache = new Map<string, AudioBuffer>();
  private micOpen = 0;

  /** The rendered note, from the cache (most recently used kept, at most NOTE_CACHE_MAX) or rendered now. */
  private noteBuffer(ctx: AudioContext, inst: InstrumentId, midi: number, opts: NoteOptions): AudioBuffer {
    const a4 = opts.a4 ?? 440;
    const dur = opts.durationSec ?? 1.6;
    const key = `${inst}:${midi}:${a4}:${dur}:${ctx.sampleRate}`;
    let buf = this.noteCache.get(key);
    if (buf) {
      this.noteCache.delete(key); // re-insert: Map order is the eviction order
    } else {
      const pcm = renderNote(inst, midiToFreq(midi, a4), ctx.sampleRate, dur);
      buf = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
      buf.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
      if (this.noteCache.size >= NOTE_CACHE_MAX) this.noteCache.delete(this.noteCache.keys().next().value!);
    }
    this.noteCache.set(key, buf);
    return buf;
  }

  /** Renders a note into the cache without playing it, so the next playNote starts at once. */
  async prefetchNote(instrument: InstrumentId, midi: number, opts: NoteOptions = {}): Promise<void> {
    this.noteBuffer(this.context(), resolveInstrument(instrument, midi), midi, opts);
  }

  /** Renders (once, then cached) and plays a piano or guitar note. */
  async playNote(instrument: InstrumentId, midi: number, opts: NoteOptions & { volume?: number } = {}): Promise<PlayingNote> {
    const ctx = await this.resume();
    const inst = resolveInstrument(instrument, midi);
    const buf = this.noteBuffer(ctx, inst, midi, opts);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 0.9;
    src.connect(g).connect(ctx.destination);
    const startsAt = ctx.currentTime + 0.03;
    src.start(startsAt);
    return {
      startsAt,
      endsAt: startsAt + buf.duration,
      instrument: inst,
      stop: () => {
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
      },
    };
  }

  /** Seconds between scheduling output and it leaving the speaker, if the browser reports it. */
  outputLatency(): number | undefined {
    return this.ctx?.outputLatency;
  }

  /** Current AudioContext time (seconds), or 0 before audio has started. */
  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

}

export const audioEngine = new AudioEngine();

/**
 * A deterministic, voice-like (or guitar-like) test signal so the whole pipeline
 * can be verified without singing — used for manual checks and automated browser tests.
 * Voice: sawtooth through a low-pass, notes with glides, vibrato and small offsets.
 * Guitar: plucked-ish decays on each open string, slightly detuned.
 */
function createTestSignal(ctx: AudioContext, kind: 'voice' | 'guitar'): { output: AudioNode; stop: () => void } {
  // Voice: vibrato 5.5 Hz, ±18 cents. Guitar: brighter, no vibrato.
  const src = buzzSource(ctx, kind === 'voice' ? { lowpassHz: 1800, vibratoCents: 18, monitorGain: 0.06 } : { lowpassHz: 2500, vibratoCents: 0, monitorGain: 0.06 });
  const { osc, env } = src;

  const voiceSeq: [number, number][] = [
    [57, +6], [60, -14], [64, +3], [62, +22], [60, 0], [55, -8],
  ];
  const guitarSeq: [number, number][] = [
    [40, -18], [45, +9], [50, -4], [55, +2], [59, -11], [64, +1],
  ];
  const seq = kind === 'voice' ? voiceSeq : guitarSeq;
  const noteLen = kind === 'voice' ? 2.2 : 2.5;
  const start = ctx.currentTime + 0.1;
  // Schedule five minutes ahead — plenty for a test session.
  for (let i = 0; i < Math.ceil(300 / noteLen); i++) {
    const [midi, cents] = seq[i % seq.length];
    const t = start + i * noteLen;
    const f = midiToFreq(midi + cents / 100);
    if (kind === 'voice') {
      osc.frequency.setValueAtTime(f * 0.97, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + 0.12); // small scoop
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.5, t + 0.08);
      env.gain.setValueAtTime(0.5, t + noteLen - 0.45);
      env.gain.linearRampToValueAtTime(0, t + noteLen - 0.3); // short breath gap
    } else {
      osc.frequency.setValueAtTime(f, t);
      env.gain.setValueAtTime(0.6, t);
      env.gain.exponentialRampToValueAtTime(0.05, t + noteLen - 0.1);
      env.gain.linearRampToValueAtTime(0, t + noteLen);
    }
  }
  osc.start(start);
  return { output: env, stop: src.stop };
}
