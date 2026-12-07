// Small SVG of one sung attempt: pitch (cents from target) over time,
// the tolerance band and the centre line. Visual evidence for the feedback.
import type { AttemptAnalysis } from '../../lesson/analysis';

const W = 320;
const H = 96;
const RANGE = 150; // cents shown above/below the target

export function AttemptTrace({ analysis }: { analysis: AttemptAnalysis }) {
  const pts = analysis.trace;
  if (pts.length < 2) return null;
  const t0 = pts[0].t;
  const span = Math.max(1, pts[pts.length - 1].t - t0);
  const y = (c: number) => H / 2 - (Math.max(-RANGE, Math.min(RANGE, c)) / RANGE) * (H / 2 - 4);
  const x = (t: number) => 4 + ((t - t0) / span) * (W - 8);
  // Break the line where frames are missing (gaps > 80 ms).
  let d = '';
  pts.forEach((p, i) => {
    const gap = i === 0 || p.t - pts[i - 1].t > 0.08;
    d += `${gap ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.cents).toFixed(1)} `;
  });
  const tol = analysis.toleranceCents;
  const med = analysis.medianCents;
  return (
    <svg className="attempt-trace" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Your pitch over time compared with the target band of plus or minus ${tol} cents`}>
      <rect x="0" y={y(tol)} width={W} height={y(-tol) - y(tol)} className="band" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="centre" />
      {med !== null && <line x1="0" x2={W} y1={y(med)} y2={y(med)} className="median" />}
      <path d={d} className="line" />
      <text x={W - 4} y="12" textAnchor="end">+{RANGE}¢</text>
      <text x={W - 4} y={H - 4} textAnchor="end">−{RANGE}¢</text>
    </svg>
  );
}
