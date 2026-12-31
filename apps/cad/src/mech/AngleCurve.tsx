// One small curve: a wheel angle (degrees) against travel or rack travel, with a mark at the value the slider is on.
import type { JSX } from 'preact';

const W = 240, H = 64, PAD = 4;

export function AngleCurve({ label, data, points, at }: { label: string; data: string; points: Array<{ x: number; y: number }>; at: number }): JSX.Element {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...ys), hi = Math.max(...ys);
  // a flat curve is drawn as a level line through the middle, not as noise blown up to full height
  const pad = Math.max(0, 0.02 - (hi - lo)) / 2, y0 = lo - pad, y1 = hi + pad;
  const px = (x: number) => PAD + ((W - 2 * PAD) * (x - x0)) / (x1 - x0 || 1);
  const py = (y: number) => H - PAD - ((H - 2 * PAD) * (y - y0)) / (y1 - y0 || 1);
  return (
    <div class="mech-curve">
      <div class="asm-row"><span class="row-name">{label}</span><span class="mtl-num">{lo.toFixed(2)}° … {hi.toFixed(2)}°</span></div>
      <svg data-curve={data} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        <line x1={px(at)} x2={px(at)} y1={0} y2={H} stroke="currentColor" stroke-opacity="0.25" />
        <polyline fill="none" stroke="var(--accent, #0b74dc)" stroke-width="1.5" points={points.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')} />
      </svg>
    </div>
  );
}
