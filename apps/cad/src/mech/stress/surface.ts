// The solver's boundary faces as a coloured triangle mesh: blue at no stress to red at the peak.
import type { V3 } from '../suspension';

export interface SolvedNodes { nodes: number[][]; boundaryFaces: Array<{ nodes: number[] }>; vonMises: number[] }
export interface ColouredMesh { positions: number[]; normals: number[]; indices: number[]; colors: number[] }

const STOPS: V3[] = [[0.13, 0.28, 0.85], [0.05, 0.7, 0.8], [0.2, 0.75, 0.25], [0.95, 0.85, 0.1], [0.85, 0.12, 0.1]];
export function stressColour(share: number): V3 {
  const x = Math.min(1, Math.max(0, share)) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
  return [0, 1, 2].map((c) => STOPS[i]![c]! + (STOPS[i + 1]![c]! - STOPS[i]![c]!) * f) as V3;
}

/** A 6-node face is drawn as four flat triangles, each node coloured by its own stress. */
const SPLIT = [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]];
export function stressSurface(r: SolvedNodes): ColouredMesh {
  const out: ColouredMesh = { positions: [], normals: [], indices: [], colors: [] };
  const peak = r.vonMises.reduce((a, b) => Math.max(a, b), 0) || 1;
  for (const face of r.boundaryFaces) {
    for (const tri of SPLIT) {
      const [a, b, c] = tri.map((k) => r.nodes[face.nodes[k]!]!) as [number[], number[], number[]];
      const u = [0, 1, 2].map((i) => b[i]! - a[i]!), v = [0, 1, 2].map((i) => c[i]! - a[i]!);
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], len = Math.hypot(...n) || 1;
      for (const k of tri) {
        const node = face.nodes[k]!;
        out.indices.push(out.positions.length / 3);
        out.positions.push(...r.nodes[node]!);
        out.normals.push(n[0]! / len, n[1]! / len, n[2]! / len);
        // linear light, as the view takes vertex colours: shown, they are the scale's own
        out.colors.push(...stressColour(r.vonMises[node]! / peak).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)));
      }
    }
  }
  return out;
}
