// The synthetic "voice" behind the test input: a sawtooth through a low-pass, optional
// vibrato, quietly audible so you hear what is analysed. Shared by the engine's demo
// signal and the simulated student. Test fixture only — says nothing about real voices.

export interface BuzzSource {
  /** Not started: the caller schedules frequency and `start()`. */
  osc: OscillatorNode;
  /** Envelope (gain starts at 0); this is the signal to analyse. */
  env: GainNode;
  stop(): void;
}

export function buzzSource(ctx: AudioContext, o: { lowpassHz: number; vibratoCents: number; monitorGain: number }): BuzzSource {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = o.lowpassHz;
  const env = ctx.createGain();
  env.gain.value = 0;
  osc.connect(lp).connect(env);

  let lfo: OscillatorNode | null = null;
  if (o.vibratoCents) {
    lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.value = o.vibratoCents;
    lfo.connect(depth).connect(osc.detune);
    lfo.start();
  }

  const monitor = ctx.createGain();
  monitor.gain.value = o.monitorGain;
  env.connect(monitor).connect(ctx.destination);

  return {
    osc,
    env,
    stop: () => {
      try {
        osc.stop();
        lfo?.stop();
      } catch {
        /* already stopped */
      }
      env.disconnect();
      monitor.disconnect();
    },
  };
}
