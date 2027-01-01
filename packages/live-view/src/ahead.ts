// Which flat faces a hand is likely to press next: those that face the viewer, the ones that look largest first.
import type { ReplyBody } from './mesh';

const data = (v: unknown): ArrayLike<number> => ('data' in (v as object) ? (v as { data: ArrayLike<number> }).data : (v as ArrayLike<number>));

export function facesInView(body: ReplyBody, eye: readonly number[], max = 24): string[] {
  const p = data(body.mesh.positions), tf = data(body.mesh.triFace), sum = body.faces.map(() => 0);
  for (let t = 0; t < tf.length; t++) {
    const f = body.faces[tf[t]], n = f?.normal;
    if (!f?.planar || !n) continue;
    const k = t * 9, u = [p[k + 3] - p[k], p[k + 4] - p[k + 1], p[k + 5] - p[k + 2]], v = [p[k + 6] - p[k], p[k + 7] - p[k + 1], p[k + 8] - p[k + 2]];
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    const to = [0, 1, 2].map((j) => eye[j] - (p[k + j] + p[k + 3 + j] + p[k + 6 + j]) / 3), far = Math.hypot(...to) || 1;
    // how large it looks: its area, turned towards the eye, seen from that far
    sum[tf[t]] += (area * (to[0] * n[0] + to[1] * n[1] + to[2] * n[2])) / far ** 3;
  }
  return body.faces.map((f, i) => ({ id: f.id, look: sum[i] })).filter((x) => x.look > 0).sort((a, b) => b.look - a.look).slice(0, max).map((x) => x.id);
}
