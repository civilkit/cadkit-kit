// A flat drawing (SVG) laid on the mesh like fabric: the flat blank and the draped net share coordinates, so a point of the drawing on the blank is
// a point on the shape.
import { svgToSketch } from '@kit/io';
import { key, type Net } from './drape';
import { add, mul, type V3 } from './surface';

export type V2 = [number, number];
export interface Pattern { lines: V2[][]; error?: 'notSvg' | 'nothing' | 'tooBig' }
export interface Place { scale: number; x: number; y: number }
export interface Wrapped { runs: Array<{ flat: V2[]; on: V3[] }>; /** share of the drawing's points that fell off the covered area */ outside: number }

type Pt = { id: string; x: number; y: number };
type Ent = { type: string; p1?: string; p2?: string; c?: string; p?: string; r?: number; pts?: string[] };

const around = (c: V2, a: V2, b: V2, from: number, sweep: number): V2[] => {
  const n = Math.max(8, Math.ceil(Math.abs(sweep) * 24 / Math.PI));
  return Array.from({ length: n + 1 }, (_, k) => { const t = from + (sweep * k) / n; return [c[0] + a[0] * Math.cos(t) + b[0] * Math.sin(t), c[1] + a[1] * Math.cos(t) + b[1] * Math.sin(t)]; });
};

function polyline(e: Ent, at: (id?: string) => V2): V2[] | null {
  if (e.type === 'line') return [at(e.p1), at(e.p2)];
  if (e.type === 'circle') return around(at(e.c), [e.r!, 0], [0, e.r!], 0, 2 * Math.PI);
  if (e.type === 'arc') {
    const c = at(e.c), a = at(e.p1), b = at(e.p2), r = Math.hypot(a[0] - c[0], a[1] - c[1]), from = Math.atan2(a[1] - c[1], a[0] - c[0]);
    const sweep = (Math.atan2(b[1] - c[1], b[0] - c[0]) - from + 4 * Math.PI) % (2 * Math.PI);
    return around(c, [r, 0], [0, r], from, sweep || 2 * Math.PI);
  }
  if (e.type === 'ellipse') {
    const c = at(e.c), p = at(e.p), u: V2 = [p[0] - c[0], p[1] - c[1]], l = Math.hypot(u[0], u[1]);
    return around(c, u, [(-u[1] / l) * e.r!, (u[0] / l) * e.r!], 0, 2 * Math.PI);
  }
  if (e.type === 'cvspline') {   // a Bezier: the reader writes one with degree = points - 1
    const cv = e.pts!.map(at);
    return Array.from({ length: 25 }, (_, k) => {
      let q = cv;
      while (q.length > 1) q = q.slice(1).map((b, i): V2 => [q[i]![0] + (b[0] - q[i]![0]) * (k / 24), q[i]![1] + (b[1] - q[i]![1]) * (k / 24)]);
      return q[0]!;
    });
  }
  return null;
}

/** The drawing as polylines in mm, the middle of its extent at (0, 0). */
export function readPattern(text: string): Pattern {
  const r = svgToSketch(text);
  if (!r.ok) return { lines: [], error: r.error.code === 'nothing' ? 'nothing' : r.error.code === 'tooMany' || r.error.code === 'tooLarge' ? 'tooBig' : 'notSvg' };
  const points = new Map((r.points as unknown as Pt[]).map((p) => [p.id, [p.x, p.y] as V2]));
  const lines = (r.entities as unknown as Ent[]).map((e) => polyline(e, (id) => points.get(id!)!)).filter((l): l is V2[] => !!l);
  if (!lines.length) return { lines: [], error: 'nothing' };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lines) for (const [x, y] of l) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return { lines: lines.map((l) => l.map(([x, y]): V2 => [x - mx, y - my])) };
}

/** Lay the drawing on the net, scaled, its middle moved (x, y) mm from the start point. Lines are cut where they leave the covered cells. */
export function wrapPattern(net: Net, lines: V2[][], place: Place): Wrapped {
  const c = net.cell;
  const on = ([x, y]: V2): V3 | null => {
    const i = Math.floor(x / c), j = Math.floor(y / c);
    if (!net.cells.has(key(i, j))) return null;
    const u = x / c - i, v = y / c - j, n = (a: number, b: number) => net.nodes.get(key(i + a, j + b))!;
    return add(add(mul(n(0, 0), (1 - u) * (1 - v)), mul(n(1, 0), u * (1 - v))), add(mul(n(0, 1), (1 - u) * v), mul(n(1, 1), u * v)));
  };
  const runs: Wrapped['runs'] = [];
  let lost = 0, total = 0;
  for (const line of lines) {
    let run: Wrapped['runs'][number] = { flat: [], on: [] };
    const end = () => { if (run.flat.length > 1) runs.push(run); run = { flat: [], on: [] }; };
    const placed = line.map(([x, y]): V2 => [x * place.scale + place.x, y * place.scale + place.y]);
    for (let s = 0; s < placed.length; s++) {
      const a = placed[s]!, b = placed[s + 1];
      // short steps, so the line bends with the surface
      const n = b ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (c / 3))) : 1;
      for (let k = 0; k < n; k++) {
        const q: V2 = b ? [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] : a, p = on(q);
        total++;
        if (p) { run.flat.push(q); run.on.push(p); } else { lost++; end(); }
      }
    }
    end();
  }
  return { runs, outside: total ? lost / total : 0 };
}
