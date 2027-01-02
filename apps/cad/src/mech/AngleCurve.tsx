// One small curve: a wheel angle (degrees) against travel or rack travel, with a mark at the value the slider is on.
import type { JSX } from 'preact';

const W = 240, H = 64, PAD = 4;

export function AngleCurve({ label, data, points, at, unit = '°', digits = 2, zero }: { label: string; data: string; points: Array<{ x: number; y: number }>; at: number; unit?: string; digits?: number; /** draws from zero with a zero line and the ends of the range, in this x unit; a y of NaN is a gap */ zero?: string }): JSX.Element {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y).filter((y) => Number.isFinite(y));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.min(...ys), hi = Math.max(...ys);
  const bottom = zero === undefined ? lo : Math.min(0, lo), top = zero === undefined ? hi : Math.max(0, hi);
  const runs: Array<Array<{ x: number; y: number }>> = [[]];
  for (const p of points) { if (Number.isFinite(p.y)) runs.at(-1)!.push(p); else runs.push([]); }
  // a flat curve is drawn as a level line through the middle, not as noise blown up to full height
  const pad = Math.max(0, 0.02 - (top - bottom)) / 2, y0 = bottom - pad, y1 = top + pad;
  const px = (x: number) => PAD + ((W - 2 * PAD) * (x - x0)) / (x1 - x0 || 1);
  const py = (y: number) => H - PAD - ((H - 2 * PAD) * (y - y0)) / (y1 - y0 || 1);
  return (
    <div class="mech-curve">
      <div class="asm-row"><span class="row-name">{label}</span><span class="mtl-num">{lo.toFixed(digits)}{unit} … {hi.toFixed(digits)}{unit}</span></div>
      <svg data-curve={data} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}>
        <line x1={px(at)} x2={px(at)} y1={0} y2={H} stroke="currentColor" stroke-opacity="0.25" />
        {zero === undefined ? null : <line data-zero x1={0} x2={W} y1={py(0)} y2={py(0)} stroke="currentColor" stroke-opacity="0.4" stroke-dasharray="3 3" />}
        {runs.filter((r) => r.length).map((r) => <polyline key={r[0]!.x} fill="none" stroke="var(--accent, #0b74dc)" stroke-width="1.5" points={r.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')} />)}
      </svg>
      {zero === undefined ? null : <div class="mtl-num" style={{ display: 'flex', justifyContent: 'space-between' }}><span>{`${x0}${zero}`}</span><span>{`${x1}${zero}`}</span></div>}
    </div>
  );
}
