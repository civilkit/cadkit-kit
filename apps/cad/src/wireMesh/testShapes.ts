// Analytic triangle soups for the wire-mesh tests (flat xyz triples, as the viewport's bodies are).
type V = [number, number, number];
const soup = (quads: V[][]): Float32Array => {
  const o: number[] = [];
  for (const q of quads) for (let k = 1; k + 1 < q.length; k++) o.push(...q[0]!, ...q[k]!, ...q[k + 1]!);
  return new Float32Array(o);
};
export function sphere(R = 50, n = 96): Float32Array {
  const at = (i: number, j: number): V => { const a = (i / n) * Math.PI - Math.PI / 2, b = (j / (2 * n)) * 2 * Math.PI; return [R * Math.cos(a) * Math.cos(b), R * Math.cos(a) * Math.sin(b), R * Math.sin(a)]; };
  const q: V[][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) q.push(i === 0 ? [at(0, 0), at(1, j + 1), at(1, j)] : i === n - 1 ? [at(i, j), at(i, j + 1), at(n, 0)] : [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]);
  return soup(q);
}
/** An open tube about z. */
export function cylinder(R = 50, h = 120, n = 360): Float32Array {
  const at = (j: number, z: number): V => [R * Math.cos((j / n) * 2 * Math.PI), R * Math.sin((j / n) * 2 * Math.PI), z];
  return soup(Array.from({ length: n }, (_, j) => [at(j, -h / 2), at(j + 1, -h / 2), at(j + 1, h / 2), at(j, h / 2)]));
}
export function box(x = 80, y = 80, z = 80, centre: V = [0, 0, 0]): Float32Array {
  const c = (i: number, j: number, k: number): V => [centre[0] + (i - 0.5) * x, centre[1] + (j - 0.5) * y, centre[2] + (k - 0.5) * z];
  return soup([
    [c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0)], [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)],
    [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)], [c(1, 1, 0), c(0, 1, 0), c(0, 1, 1), c(1, 1, 1)],
    [c(0, 1, 0), c(0, 0, 0), c(0, 0, 1), c(0, 1, 1)], [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)],
  ]);
}
/** An 80 mm box hollowed with a 2 mm wall and a small square opening in the top: one connected solid. */
export function hollowBox(): Float32Array {
  const q: V[][] = [];
  for (const [h, out] of [[40, true], [38, false]] as const) {
    const c = (x: number, y: number, z: number): V => [x * h, y * h, z * h];
    const add = (...p: V[]) => q.push(out ? p : [...p].reverse());
    add(c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1));
    add(c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1));
    add(c(1, 1, -1), c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1));
    add(c(-1, 1, -1), c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1));
    add(c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1));
    // the top: a frame round a 16 mm opening
    const o: V[] = [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], i: V[] = [[-8, -8, h], [8, -8, h], [8, 8, h], [-8, 8, h]];
    for (let k = 0; k < 4; k++) add(o[k]!, o[(k + 1) % 4]!, i[(k + 1) % 4]!, i[k]!);
  }
  // the wall of the opening, joining the two
  const top: V[] = [[-8, -8, 40], [8, -8, 40], [8, 8, 40], [-8, 8, 40]], low: V[] = [[-8, -8, 38], [8, -8, 38], [8, 8, 38], [-8, 8, 38]];
  for (let k = 0; k < 4; k++) q.push([top[k]!, top[(k + 1) % 4]!, low[(k + 1) % 4]!, low[k]!].reverse() as V[]);
  return soup(q);
}
