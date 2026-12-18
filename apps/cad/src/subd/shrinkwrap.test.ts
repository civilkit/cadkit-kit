import { describe, expect, it } from 'vitest';
import { buildHalfShellCage, buildQuadBoxCage, chooseGridDivisions, shrinkwrapCage, type NearestHit, type V3 } from './shrinkwrap';

const sphereNearest = (r: number) => (p: V3): NearestHit => {
  const d = Math.hypot(p[0], p[1], p[2]) || 1;
  const n: V3 = [p[0] / d, p[1] / d, p[2] / d];
  return { pos: [n[0] * r, n[1] * r, n[2] * r], normal: n };
};

describe('subd shrinkwrap', () => {
  it('builds a closed all-quad bounding box cage with proportional divisions', () => {
    expect(chooseGridDivisions({ min: [0, 0, 0], max: [200, 100, 50] }, 10)).toEqual([10, 5, 4]);
    const cage = buildQuadBoxCage({ min: [-10, -10, -10], max: [10, 10, 10] }, 4, 4, 4);
    expect(cage.faces).toHaveLength(6 * 4 * 4);
    expect(cage.faces.every((f) => f.length === 4)).toBe(true);
    // Every directed edge has an exact opposite half-edge (closed manifold)
    const edges = new Set<string>();
    for (const f of cage.faces) for (let i = 0; i < 4; i++) edges.add(`${f[i]}->${f[(i + 1) % 4]}`);
    for (const f of cage.faces) for (let i = 0; i < 4; i++) expect(edges.has(`${f[(i + 1) % 4]}->${f[i]}`)).toBe(true);
  });

  it('shrinkwraps a box cage onto a sphere with optional normal offset', () => {
    const cage = buildQuadBoxCage({ min: [-50, -50, -50], max: [50, 50, 50] }, 6, 6, 6);
    const wrapped = shrinkwrapCage(cage.points, cage.faces, sphereNearest(40), { limitCompensation: false });
    const radii = wrapped.map((p) => Math.hypot(p[0], p[1], p[2]));
    expect(Math.min(...radii)).toBeGreaterThan(38);
    expect(Math.max(...radii)).toBeLessThan(41);

    const offset = shrinkwrapCage(cage.points, cage.faces, sphereNearest(40), { offsetMm: 5, limitCompensation: false });
    const rOff = offset.map((p) => Math.hypot(p[0], p[1], p[2]));
    expect(Math.min(...rOff)).toBeGreaterThan(43);
    expect(Math.max(...rOff)).toBeLessThan(46);
  });

  it('keeps mirror-plane seam vertices pinned on the symmetry plane', () => {
    const cage = buildQuadBoxCage({ min: [-20, 0, -20], max: [20, 20, 20] }, 4, 4, 4);
    const seamIds = cage.points.map((p, i) => (Math.abs(p[1]) < 1e-6 ? i : -1)).filter((i) => i >= 0);
    const wrapped = shrinkwrapCage(cage.points, cage.faces, sphereNearest(25), { mirrorPlane: 'xz' });
    for (const i of seamIds) expect(wrapped[i][1]).toBe(0);
  });

  it('builds an open-bottom mirrored half-shell cage and respects clipFloor', () => {
    const half = buildHalfShellCage({ min: [0, -100, 0], max: [400, 100, 120] }, 8, 4, 4, 'z', 'xz');
    expect(half.points.every((p) => p[1] >= 0)).toBe(true);
    expect(half.faces.every((f) => f.length === 4)).toBe(true);
    const clipped = shrinkwrapCage(half.points, half.faces, sphereNearest(80), { mirrorPlane: 'xz', clipFloor: 20, upAxis: 'z', limitCompensation: false });
    expect(Math.min(...clipped.map((p) => p[2]))).toBeGreaterThanOrEqual(19.5);
  });
});
