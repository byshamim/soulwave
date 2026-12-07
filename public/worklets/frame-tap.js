// AudioWorklet "frame tap": keeps a ring buffer of the latest `windowSize`
// samples and posts an ordered copy to the main thread every `hopSize` samples.
// Runs on the audio rendering thread — keep it allocation-light and simple.
class FrameTap extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.configure(o.windowSize || 2048, o.hopSize || 1024);
  }

  configure(windowSize, hopSize) {
    this.size = windowSize;
    this.hop = hopSize;
    this.ring = new Float32Array(windowSize);
    this.write = 0;
    this.filled = 0;
    this.sinceHop = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      const n = channel.length;
      for (let i = 0; i < n; i++) {
        this.ring[this.write] = channel[i];
        this.write = (this.write + 1) % this.size;
      }
      this.filled = Math.min(this.size, this.filled + n);
      this.sinceHop += n;
      if (this.sinceHop >= this.hop && this.filled === this.size) {
        this.sinceHop = 0;
        const frame = new Float32Array(this.size);
        frame.set(this.ring.subarray(this.write), 0);
        frame.set(this.ring.subarray(0, this.write), this.size - this.write);
        // eslint-disable-next-line no-undef
        this.port.postMessage({ time: currentTime, samples: frame }, [frame.buffer]);
      }
    }
    return true; // keep alive while connected
  }
}

registerProcessor('frame-tap', FrameTap);
