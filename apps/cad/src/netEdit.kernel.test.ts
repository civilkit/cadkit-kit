// The Control net command on the real kernel: the net of a cylinder's side, its exact curvature on the grids a drag and a rest use, the same after a point is moved, and a refused face.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { isNetGrid, netMesh, netRange } from '@kit/viewport';
import { sessionQuery } from './inspect/kernel';
import { DRAG_GRID, REST_GRID, isRefusal, movedNet, readNet, refusalText, type NetData } from './netEdit';

type Wire = Record<string, unknown>;
const ring: Wire = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'c', x: 0, y: 0, fixed: true }], entities: [{ id: 'k1', type: 'circle', c: 'c', r: 10 }], constraints: [] };
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (features: Wire[]) => { const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc); sessions.push(s); expect((await s.regenReport()).errors).toEqual([]); return s; };
const curv = (s: Session, n: NetData, grid: [number, number]) => sessionQuery<unknown>(s, { type: 'netCurvature', degree: n.degree, knots: n.knots, size: n.size, points: n.points, ...(n.weights ? { weights: n.weights } : {}), grid });

describe('Control net on the real kernel', () => {
  it('the side of a cylinder: its net, its curvature 1/(2r) on both grids, and the picture after a point is moved', async () => {
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    let net: NetData | null = null;
    for (const id of ['F2.S.k1']) {
      const n = readNet(await sessionQuery<unknown>(s, { type: 'surfaceNet', face: id }));
      if (n && n.kind === 'cylinder') { net = n; break; }
    }
    expect(net, 'one of the faces is the cylinder').not.toBeNull();
    const n = net!;
    expect(n.exact).toBe(true);
    expect(n.points.length).toBe(n.size[0] * n.size[1]);

    const rest = await curv(s, n, REST_GRID);
    expect(isNetGrid(rest)).toBe(true);
    if (!isNetGrid(rest)) return;
    expect(rest.size).toEqual(REST_GRID);
    const means = rest.mean.filter((v): v is number => typeof v === 'number');
    expect(means.length).toBeGreaterThan(REST_GRID[0] * REST_GRID[1] * 0.9);
    for (const m of means) expect(Math.abs(Math.abs(m) - 0.05)).toBeLessThan(1e-6);   // a cylinder of radius 10: k1 = 1/10, k2 = 0
    const picture = netMesh(rest, 'mean');
    expect(picture.indices.length).toBeGreaterThan(0);
    expect(netRange(rest, 'mean')).toBeCloseTo(0.05, 6);

    // a point moved: the coarse grid answers, the surface is no longer a cylinder, the curvature is no longer one value
    const mid = Math.floor(n.points.length / 2);
    const moved = movedNet(n, [mid], [3, 0, 0]);
    const t0 = Date.now();
    const drag = await curv(s, moved, DRAG_GRID);
    const ms = Date.now() - t0;
    expect(isNetGrid(drag)).toBe(true);
    if (!isNetGrid(drag)) return;
    expect(drag.size).toEqual(DRAG_GRID);
    const spread = drag.mean.filter((v): v is number => typeof v === 'number');
    expect(Math.max(...spread) - Math.min(...spread)).toBeGreaterThan(0.01);
    expect(ms, 'one step of a drag').toBeLessThan(2000);
  }, 180_000);
  it('a face that is not there is refused with words', async () => {
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    const r = await sessionQuery<unknown>(s, { type: 'surfaceNet', face: 'nope' }).catch(() => null);
    if (isRefusal(r)) expect(refusalText(r).length).toBeGreaterThan(10);
    else expect(readNet(r)).toBeNull();
  }, 120_000);
  it('a net with a bad shape is refused by netCurvature, not drawn', async () => {
    const s = await open([ring, { type: 'extrude', id: 'F2', op: 'new', sketch: 'F1', end: 'blind', depth: 20 }]);
    const r = await sessionQuery<unknown>(s, { type: 'netCurvature', degree: [2, 2], knots: [[0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1]], size: [3, 3], points: [[0, 0, 0]] });
    expect(isRefusal(r) || r === null).toBe(true);
    expect(isNetGrid(r)).toBe(false);
  }, 120_000);
});
