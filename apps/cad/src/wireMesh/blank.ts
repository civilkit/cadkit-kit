// The flat blank: the draped cells laid out square again at full size, with the outline to cut.
import { at, key, netEdges, type Net } from './drape';

export interface BlankLayout { width: number; height: number; mesh: Array<[number, number, number, number]>; cut: Array<[number, number, number, number]>; start: [number, number] }

/** Segments in mm, x to the right and y up, with the lower-left crossing at the origin. */
export function blankLayout(net: Net): BlankLayout {
  const ij = [...net.nodes.keys()].map(at), c = net.cell;
  const i0 = Math.min(...ij.map((p) => p[0])), j0 = Math.min(...ij.map((p) => p[1]));
  const width = (Math.max(...ij.map((p) => p[0])) - i0) * c, height = (Math.max(...ij.map((p) => p[1])) - j0) * c;
  const mesh: BlankLayout['mesh'] = [], cut: BlankLayout['cut'] = [];
  for (const [a, b] of netEdges(net)) {
    const [i, j] = at(a), [k, l] = at(b);
    const seg: [number, number, number, number] = [(i - i0) * c, (j - j0) * c, (k - i0) * c, (l - j0) * c];
    const sides = Number(net.cells.has(a)) + Number(net.cells.has(j === l ? key(i, j - 1) : key(i - 1, j)));
    (sides === 1 ? cut : mesh).push(seg);
  }
  return { width, height, mesh, cut, start: [-i0 * c, -j0 * c] };
}

const f = (n: number) => +n.toFixed(3);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `pattern`: lines in mm from the start point (pattern.ts). */
export function blankSvg(net: Net, o: { caption: string; pattern?: Array<Array<[number, number]>> }): string {
  const l = blankLayout(net), pad = 10, W = Math.max(l.width + 2 * pad, 200), H = l.height + 40;
  const x = (v: number) => f(pad + v), y = (v: number) => f(pad + l.height - v);
  const path = (segs: BlankLayout['mesh']) => segs.map(([a, b, c, d]) => `M${x(a)} ${y(b)}L${x(c)} ${y(d)}`).join('');
  const [sx, sy] = [x(l.start[0]), y(l.start[1])];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}mm" height="${f(H)}mm" viewBox="0 0 ${f(W)} ${f(H)}"><rect width="100%" height="100%" fill="#fff"/>`
    + `<path d="${path(l.mesh)}" fill="none" stroke="#999" stroke-width="0.25"/><path d="${path(l.cut)}" fill="none" stroke="#000" stroke-width="0.6"/>`
    + (o.pattern?.length ? `<path id="pattern" d="${o.pattern.map((l2) => l2.map(([a, b], i) => `${i ? 'L' : 'M'}${x(l.start[0] + a)} ${y(l.start[1] + b)}`).join('')).join('')}" fill="none" stroke="#06c" stroke-width="0.4"/>` : '')
    + `<path d="M${f(sx - 12)} ${sy}h24M${sx} ${f(sy - 12)}v24" fill="none" stroke="#d00" stroke-width="0.8"/><circle cx="${sx}" cy="${sy}" r="2.5" fill="#d00"/><path d="M${sx} ${f(sy - 18)}l-3 6h6z" fill="#d00"/>`
    + `<g font-family="sans-serif" font-size="5"><text x="${pad}" y="${f(H - 14)}">${esc(o.caption)}</text></g>`
    + `<path d="M${pad} ${f(H - 6)}h50m0 -2v4m-50 -4v4" fill="none" stroke="#000" stroke-width="0.5"/><text x="${pad + 54}" y="${f(H - 4)}" font-family="sans-serif" font-size="5">50 mm</text></svg>`;
}

/** DXF R12 in mm: layers MESH, CUT, START and, with a drawing on it, PATTERN. */
export function blankDxf(net: Net, pattern: Array<Array<[number, number]>> = []): string {
  const l = blankLayout(net), out: Array<string | number> = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'];
  const line = (layer: string, [a, b, c, d]: [number, number, number, number]) => out.push(0, 'LINE', 8, layer, 10, f(a), 20, f(b), 11, f(c), 21, f(d));
  for (const s of l.mesh) line('MESH', s);
  for (const s of l.cut) line('CUT', s);
  for (const run of pattern) for (let i = 1; i < run.length; i++) line('PATTERN', [l.start[0] + run[i - 1]![0], l.start[1] + run[i - 1]![1], l.start[0] + run[i]![0], l.start[1] + run[i]![1]]);
  out.push(0, 'CIRCLE', 8, 'START', 10, f(l.start[0]), 20, f(l.start[1]), 40, 2.5);
  out.push(0, 'ENDSEC', 0, 'EOF');
  return out.join('\n') + '\n';
}
