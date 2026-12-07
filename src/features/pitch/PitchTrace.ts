// Scrolling pitch-trace renderer (canvas). Called from requestAnimationFrame.
import { midiToName } from '../../music/notes';

export interface TracePoint {
  t: number;
  midi: number | null;
}

const WINDOW_SEC = 8;
const HALF_RANGE = 6; // semitones above/below the centre

export class PitchTraceRenderer {
  private centre = 60;
  private colors: Record<string, string> = {};
  private colorsAt = 0;

  constructor(private canvas: HTMLCanvasElement) {}

  private readColors(now: number) {
    if (now - this.colorsAt < 1000) return;
    const cs = getComputedStyle(this.canvas);
    for (const k of ['--text', '--muted', '--line', '--accent', '--accent-soft', '--warm']) {
      this.colors[k] = cs.getPropertyValue(k).trim() || '#888';
    }
    this.colorsAt = now;
  }

  draw(points: TracePoint[], nowT: number, target: number | null, toleranceCents: number, frameNow: number) {
    const c = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    if (!g) return;
    this.readColors(frameNow);
    const col = this.colors;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    // Centre on the target; widen towards the singer when they move far from it,
    // and gently follow the singer when singing freely.
    const recent = points.filter((p) => p.midi !== null && nowT - p.t < 1.5).map((p) => p.midi as number);
    const sung = recent.length ? recent.sort((a, b) => a - b)[recent.length >> 1] : null;
    let desired = target ?? sung ?? this.centre;
    if (target !== null && sung !== null && Math.abs(sung - target) > HALF_RANGE - 1.5) {
      // Keep both in view when possible, otherwise follow the voice.
      desired = Math.abs(sung - target) <= 2 * HALF_RANGE - 3 ? (sung + target) / 2 : sung;
    }
    this.centre += (desired - this.centre) * (target === null ? 0.04 : 0.08);

    const lo = this.centre - HALF_RANGE;
    const hi = this.centre + HALF_RANGE;
    const y = (m: number) => h - ((m - lo) / (hi - lo)) * h;
    const x = (t: number) => w - ((nowT - t) / WINDOW_SEC) * (w - 36);

    // Semitone grid with labels on natural notes.
    g.font = '11px system-ui, -apple-system, sans-serif';
    g.textBaseline = 'middle';
    for (let m = Math.ceil(lo); m <= Math.floor(hi); m++) {
      const { name, label } = midiToName(m);
      const natural = !name.includes('♯');
      g.strokeStyle = col['--line'];
      g.globalAlpha = natural ? 0.9 : 0.35;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(36, y(m));
      g.lineTo(w, y(m));
      g.stroke();
      if (natural) {
        g.globalAlpha = 0.8;
        g.fillStyle = col['--muted'];
        g.fillText(label, 4, y(m));
      }
    }
    g.globalAlpha = 1;

    // Target band.
    if (target !== null) {
      const band = toleranceCents / 100;
      g.fillStyle = col['--accent-soft'];
      g.fillRect(36, y(target + band), w - 36, y(target - band) - y(target + band));
      g.strokeStyle = col['--accent'];
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(36, y(target));
      g.lineTo(w, y(target));
      g.stroke();
      g.setLineDash([]);
    }

    // Trace — sage when within tolerance of the target (or nearest note), warm otherwise.
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    let prev: TracePoint | null = null;
    for (const p of points) {
      if (p.midi === null || nowT - p.t > WINDOW_SEC) {
        prev = null;
        continue;
      }
      if (prev && prev.midi !== null && p.t - prev.t < 0.1) {
        const ref = target ?? Math.round(p.midi);
        const inside = Math.abs(p.midi - ref) * 100 <= toleranceCents;
        g.strokeStyle = inside ? col['--accent'] : col['--warm'];
        g.beginPath();
        g.moveTo(x(prev.t), y(prev.midi));
        g.lineTo(x(p.t), y(p.midi));
        g.stroke();
      }
      prev = p;
    }

    // Current position marker.
    const last = points[points.length - 1];
    if (last && last.midi !== null && nowT - last.t < 0.15) {
      g.fillStyle = col['--text'];
      g.beginPath();
      g.arc(x(last.t), y(last.midi), 5, 0, Math.PI * 2);
      g.fill();
    }
  }
}
