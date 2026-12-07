// Metronome using the "two clocks" look-ahead pattern: a coarse JS timer wakes up
// every 25 ms and schedules clicks precisely on the AudioContext clock.
// The scheduling maths (TickClock, tapTempo) is pure and unit-tested.

export type ClickSound = 'click' | 'wood' | 'soft';

export interface MetronomeSettings {
  bpm: number;
  beatsPerBar: number;
  /** Ticks per beat: 1 = quarter notes, 2 = eighths, 3 = triplets, 4 = sixteenths */
  subdivision: number;
  accentFirstBeat: boolean;
  sound: ClickSound;
  volume: number; // 0–1
}

export const DEFAULT_METRONOME: MetronomeSettings = {
  bpm: 72,
  beatsPerBar: 4,
  subdivision: 1,
  accentFirstBeat: true,
  sound: 'wood',
  volume: 0.7,
};

export const BPM_MIN = 30;
export const BPM_MAX = 220;

export const clampBpm = (bpm: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(bpm)));

export interface Tick {
  time: number;
  index: number;
  /** 0-based beat within bar */
  beat: number;
  /** 0-based subdivision within beat */
  sub: number;
  level: 'bar' | 'beat' | 'sub';
}

export class TickClock {
  private index = 0;
  private nextTime: number;

  constructor(
    startTime: number,
    private settings: MetronomeSettings,
  ) {
    this.nextTime = startTime;
  }

  /** Change tempo/metre; takes effect from the next tick. */
  update(settings: MetronomeSettings): void {
    if (settings.subdivision !== this.settings.subdivision || settings.beatsPerBar !== this.settings.beatsPerBar) {
      // Restart counting at the next tick so the downbeat stays meaningful.
      this.index = 0;
    }
    this.settings = settings;
  }

  /** Returns (and consumes) every tick scheduled before `horizon`. */
  ticksUntil(horizon: number): Tick[] {
    const out: Tick[] = [];
    while (this.nextTime < horizon) {
      const { subdivision, beatsPerBar, bpm, accentFirstBeat } = this.settings;
      const sub = this.index % subdivision;
      const beat = Math.floor(this.index / subdivision) % beatsPerBar;
      const level: Tick['level'] = sub !== 0 ? 'sub' : beat === 0 && accentFirstBeat ? 'bar' : 'beat';
      out.push({ time: this.nextTime, index: this.index, beat, sub, level });
      this.index++;
      this.nextTime += 60 / bpm / subdivision;
    }
    return out;
  }
}

/** Tap tempo from tap timestamps (ms). Uses the median of the last intervals. */
export function tapTempo(tapsMs: number[]): number | null {
  const recent: number[] = [];
  for (let i = tapsMs.length - 1; i > 0 && recent.length < 5; i--) {
    const gap = tapsMs[i] - tapsMs[i - 1];
    if (gap > 2000 || gap <= 0) break;
    recent.push(gap);
  }
  if (recent.length < 2) return null;
  const s = recent.sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return clampBpm(60000 / median);
}

const LOOKAHEAD_SEC = 0.12;
const TIMER_MS = 25;

/** Browser runtime: schedules sounds on an AudioContext. */
export class Metronome {
  private clock: TickClock | null = null;
  private timer: number | null = null;
  private recent: Tick[] = [];
  private noise: AudioBuffer | null = null;

  constructor(
    private ctx: AudioContext,
    private settings: MetronomeSettings,
  ) {}

  get running(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.running) return;
    this.clock = new TickClock(this.ctx.currentTime + 0.08, this.settings);
    this.recent = [];
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TIMER_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.clock = null;
    this.recent = [];
  }

  update(settings: MetronomeSettings): void {
    this.settings = settings;
    this.clock?.update(settings);
  }

  /** The most recent tick that has already sounded (for visuals). */
  currentTick(): Tick | null {
    const now = this.ctx.currentTime;
    let last: Tick | null = null;
    for (const t of this.recent) if (t.time <= now) last = t;
    return last;
  }

  private schedule(): void {
    if (!this.clock) return;
    const ticks = this.clock.ticksUntil(this.ctx.currentTime + LOOKAHEAD_SEC);
    for (const t of ticks) this.playClick(t);
    this.recent.push(...ticks);
    const now = this.ctx.currentTime;
    this.recent = this.recent.filter((t) => t.time > now - 1);
  }

  private playClick(t: Tick): void {
    const { ctx } = this;
    const vol = this.settings.volume * (t.level === 'bar' ? 1 : t.level === 'beat' ? 0.7 : 0.4);
    const out = ctx.createGain();
    out.connect(ctx.destination);

    if (this.settings.sound === 'wood') {
      // Short filtered noise burst — a soft woodblock.
      if (!this.noise) {
        this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = t.level === 'bar' ? 1900 : t.level === 'beat' ? 1400 : 1100;
      bp.Q.value = 8;
      out.gain.setValueAtTime(vol * 2.2, t.time);
      out.gain.exponentialRampToValueAtTime(0.0001, t.time + 0.045);
      src.connect(bp).connect(out);
      src.start(t.time);
      src.stop(t.time + 0.05);
      return;
    }

    const osc = ctx.createOscillator();
    osc.type = this.settings.sound === 'soft' ? 'sine' : 'triangle';
    const base = this.settings.sound === 'soft' ? 440 : 1000;
    osc.frequency.value = t.level === 'bar' ? base * 1.5 : t.level === 'beat' ? base : base * 0.8;
    const len = this.settings.sound === 'soft' ? 0.12 : 0.04;
    out.gain.setValueAtTime(0.0001, t.time);
    out.gain.exponentialRampToValueAtTime(vol * 0.6, t.time + 0.003);
    out.gain.exponentialRampToValueAtTime(0.0001, t.time + len);
    osc.connect(out);
    osc.start(t.time);
    osc.stop(t.time + len + 0.01);
  }
}
