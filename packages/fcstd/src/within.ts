// How much of one solid lies outside another, from their triangles: straight lines through the first, and on each the pieces that are not in
// the second. Exact along the lines; across them as fine as they lie. No kernel here.

/** Triangles, three points of three numbers each, with their fronts outside. */
export type Triangles = ArrayLike<number>;
/** A piece of a line that is in the first solid and not in the second: its length and its middle. */
export interface Piece { length: number; mid: [number, number, number] }

/** The triangles by the cells of a grid across the axis `w`, and where a line along it goes in and out of them. */
function crossings(t: Triangles, u: number, v: number, w: number, min: number[], size: number[], n: number) {
  const cells: number[][] = Array.from({ length: n * n }, () => []), cell = (x: number, c: number) => Math.floor(((x - min[c]) / size[c]) * n);
  for (let i = 0; i + 8 < t.length; i += 9) {
    const [a, b] = [u, v].map((c) => { const q = [t[i + c], t[i + 3 + c], t[i + 6 + c]]; return [Math.max(0, cell(Math.min(...q), c)), Math.min(n - 1, cell(Math.max(...q), c))]; });
    for (let x = a[0]; x <= a[1]; x++) for (let y = b[0]; y <= b[1]; y++) cells[x * n + y].push(i);
  }
  /** the stretches of the line at (p, q) that are inside; null when it goes in and does not come out */
  return (x: number, y: number, p: number, q: number): Array<[number, number]> | null => {
    const hits: Array<[number, number]> = [];
    for (const i of cells[x * n + y]) {
      const au = t[i + u] - p, av = t[i + v] - q, bu = t[i + 3 + u] - p, bv = t[i + 3 + v] - q, cu = t[i + 6 + u] - p, cv = t[i + 6 + v] - q;
      const a = bu * cv - bv * cu, b = cu * av - cv * au, c = au * bv - av * bu, all = a + b + c;
      if (all === 0 || !((a > 0 && b > 0 && c > 0) || (a < 0 && b < 0 && c < 0))) continue;
      hits.push([(a * t[i + w] + b * t[i + 3 + w] + c * t[i + 6 + w]) / all, all > 0 ? -1 : 1]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    // solids of one shape may overlap, so the depth counts, not whether it is odd
    const out: Array<[number, number]> = []; let depth = 0;
    for (const [h, d] of hits) { if (!depth) out.push([h, h]); depth += d; if (!depth) out[out.length - 1][1] = h; }
    return depth ? null : out;
  };
}

/** The pieces of `inner` that are not in `outer`, and the length of all that was looked at; null when there is too little to tell. */
export function piecesOutside(inner: Triangles, outer: Triangles, lines = 96): { pieces: Piece[]; all: number } | null {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < inner.length; i++) { const c = i % 3; if (inner[i] < min[c]) min[c] = inner[i]; if (inner[i] > max[c]) max[c] = inner[i]; }
  const size = max.map((x, i) => x - min[i]);
  if (!size.every((x) => x > 0 && Number.isFinite(x))) return null;
  // along the shortest side, so that most lines meet it
  const w = size.indexOf(Math.min(...size)), u = (w + 1) % 3, v = (w + 2) % 3;
  for (const n of [lines, lines * 4]) {
    const E = crossings(inner, u, v, w, min, size, n), X = crossings(outer, u, v, w, min, size, n), pieces: Piece[] = [];
    let all = 0, met = 0, torn = 0;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
      // not in the middle of the cells, where edges of a part like to lie
      const p = min[u] + ((x + ((x * 7 + y * 3) % 11 + 0.37) / 11.9) / n) * size[u], q = min[v] + ((y + ((x * 5 + y * 8) % 13 + 0.41) / 14.1) / n) * size[v];
      const e = E(x, y, p, q);
      if (e && !e.length) continue;
      const o = e && X(x, y, p, q);
      if (!e || !o) { torn++; continue; }
      met++;
      for (const [a, b] of e) {
        all += b - a;
        let from = a;
        for (const [c, d] of [...o, [Infinity, Infinity]]) {
          if (d <= from) continue;
          const to = Math.min(c, b);
          if (to > from) { const mid = [0, 0, 0] as [number, number, number]; mid[u] = p; mid[v] = q; mid[w] = (from + to) / 2; pieces.push({ length: to - from, mid }); }
          from = Math.max(from, d);
          if (from >= b) break;
        }
      }
    }
    if (met >= 1500 || n > lines) return met < 200 || torn > met / 20 ? null : { pieces, all };
  }
  return null;
}
