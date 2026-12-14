import { describe, expect, it } from 'vitest';
import { deltaBetween, moveDir, movePoint, type Frame, type Rigid } from '@kit/motion';
import { instanceOfName } from './model';
import { displayBody, type ShowBody } from './display';

const frame = (o: number[], deg = 0): Frame => {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  return { o, x: [c, 0, -s], y: [0, 1, 0], z: [s, 0, c] };
};
const near = (a: number[], b: number[], tol = 1e-9) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(tol));

describe('displayBody with a pose', () => {
  const body: ShowBody = {
    mesh: { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), triFace: new Int32Array([0, 1]), faceIds: ['F1.C0@F1.1', 'F1.C0@F2.1'] },
    edges: [{ key: 'F1.S.e1@F2.1|F1.S.e2@F2.1', pts: [[5, 0, 0], [6, 0, 0]] }],
    box: { min: [0, 0, 0], max: [6, 1, 0] },
  };
  const inserts = new Set(['F1', 'F2']);
  const base = { inserts, hidden: new Set<string>(), explode: { spread: 0, dir: 'auto' as const, manual: {} } };
  it('returns the same body with no pose', () => { expect(displayBody(body, base)).toBe(body); });
  it('moves only the posed component, with its normals and edges', () => {
    const turn90 = deltaBetween(frame([0, 0, 0]), frame([0, 0, 0], 90)); // about +y: x -> -z
    const shown = displayBody(body, { ...base, pose: new Map([['F2', turn90]]) });
    const P = shown.mesh.positions;
    near([...P.slice(0, 9)], [0, 0, 0, 1, 0, 0, 0, 1, 0]); // F1 untouched
    near([...P.slice(9, 12)], [0, 0, -5], 1e-6); // (5,0,0) turned about y by 90 degrees
    near([...shown.mesh.normals.slice(9, 12)], [1, 0, 0], 1e-6); // (0,0,1) -> (1,0,0)
    near(shown.edges[0].pts[1], [0, 0, -6], 1e-6);
  });

  // the straightforward version (a regex per triangle, an array per vertex): what displayBody must still give
  const reference = (b: ShowBody, ins: ReadonlySet<string>, hidden: ReadonlySet<string>, pose: ReadonlyMap<string, Rigid>) => {
    const { positions, normals, triFace, faceIds } = b.mesh;
    const keep: number[] = [];
    for (let t = 0; t < triFace.length; t++) { const c = instanceOfName(faceIds[triFace[t]], ins)?.comp; if (!c || !hidden.has(c)) keep.push(t); }
    const P = new Float32Array(keep.length * 9), N = new Float32Array(keep.length * 9);
    keep.forEach((t, i) => {
      const rig = pose.get(instanceOfName(faceIds[triFace[t]], ins)?.comp ?? '');
      for (let v = 0; v < 3; v++) {
        const k = t * 9 + v * 3, q = i * 9 + v * 3, p = [positions[k], positions[k + 1], positions[k + 2]], nn = [normals[k], normals[k + 1], normals[k + 2]];
        const pp = rig ? movePoint(rig, p) : p, nm = rig ? moveDir(rig, nn) : nn;
        for (let a = 0; a < 3; a++) { P[q + a] = pp[a]; N[q + a] = nm[a]; }
      }
    });
    return { P, N, F: keep.map((t) => triFace[t]) };
  };
  it('gives what the plain version gives, frame after frame, with parts hidden and inserts changed', () => {
    const faces = Array.from({ length: 12 }, (_, i) => `F1.S.f${i}@F${(i % 4) + 2}.1`);
    const tris = 300;
    const positions = new Float32Array(tris * 9).map((_, i) => Math.sin(i * 1.7) * 40), normals = new Float32Array(tris * 9).map((_, i) => Math.cos(i * 0.9));
    const triFace = Int32Array.from({ length: tris }, (_, t) => (t * 7) % faces.length);
    const big: ShowBody = { mesh: { positions, normals, triFace, faceIds: faces }, edges: [], box: { min: [0, 0, 0], max: [1, 1, 1] } };
    const ins = new Set(['F2', 'F3', 'F4', 'F5']);
    for (let k = 0; k < 4; k++) {
      const pose = new Map<string, Rigid>([['F2', deltaBetween(frame([0, 0, 0]), frame([k * 3, 1, 2], 20 * k))], ['F4', deltaBetween(frame([0, 0, 0]), frame([0, k, 0], -15 * k))]]);
      const hidden = new Set(k === 2 ? ['F3'] : []);
      const shown = displayBody(big, { inserts: ins, hidden, explode: { spread: 0, dir: 'auto' as const, manual: {} }, pose });
      const want = reference(big, ins, hidden, pose);
      expect([...shown.mesh.triFace]).toEqual(want.F);
      near([...shown.mesh.positions], [...want.P], 1e-5);
      near([...shown.mesh.normals], [...want.N], 1e-5);
    }
    // a different set of inserts reads the names again (the instance of each name is kept per names array)
    const only = new Set(['F2']);
    const pose = new Map<string, Rigid>([['F3', deltaBetween(frame([0, 0, 0]), frame([9, 0, 0]))]]);
    expect([...displayBody(big, { inserts: only, hidden: new Set(), explode: { spread: 0, dir: 'auto' as const, manual: {} }, pose }).mesh.positions]).toEqual([...positions]);
  });
});
