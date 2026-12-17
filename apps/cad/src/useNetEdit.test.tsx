import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import type { NetGridData } from '@kit/viewport';
import { useNetEdit, type NetHost, type NetViewport } from './useNetEdit';
import { createNetStore } from './netState';
import { DRAG_GRID, REST_GRID, type NetData, type V3 } from './netEdit';

afterEach(cleanup);
const net = (): NetData => {
  const points: V3[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) points.push([i, j, 0]);
  return { face: 'F2.C1', kind: 'bspline', degree: [2, 2], knots: [[0, 0, 0, 1, 1, 1], [0, 0, 0, 1, 1, 1]], size: [3, 3], points, weights: null, ties: [], exact: true };
};
/** A grid of the asked size whose mean curvature is `k` everywhere. */
const grid = (g: [number, number], k = 0.1): NetGridData => {
  const points: V3[] = [];
  for (let i = 0; i < g[0]; i++) for (let j = 0; j < g[1]; j++) points.push([i, j, 0]);
  return { size: g, points, normals: points.map(() => [0, 0, 1] as V3), gaussian: points.map(() => 0), mean: points.map(() => k) };
};
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });

function fakeViewport() {
  const cage: Array<{ shape: { points: V3[] } | null; sink: unknown }> = [];
  const preview: Array<{ colors?: ArrayLike<number> } | null> = [];
  const vp: NetViewport = { setCage: (shape, sink) => { cage.push({ shape: shape as never, sink }); }, setCagePreview: (m) => { preview.push(m as never); } };
  return { vp, cage, preview };
}
function Probe(p: { host: NetHost; store: ReturnType<typeof createNetStore>; face: string | null; vp: NetViewport; blocked?: boolean }) {
  useNetEdit(p.host, p.store, p.face, () => p.vp, 'mean', !!p.blocked);
  return null;
}
type Sink = { drag: { move(ids: number[], d: V3): void; end(ids: number[], d: V3): Promise<void>; cancel(): void }; pick(h: { kind: 'point'; index: number }, additive: boolean): void };

describe('useNetEdit', () => {
  it('asks nothing while off', async () => {
    const store = createNetStore(), faceNet = vi.fn(async () => net()), { vp, cage } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet, netCurvature: async () => grid(REST_GRID) }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    expect(faceNet).not.toHaveBeenCalled();
    expect(cage).toHaveLength(0);
  });
  it('on: reads the net of the picked face, draws its points and the coloured surface at the finer grid', async () => {
    const store = createNetStore(); store.on.value = true;
    const faceNet = vi.fn(async () => net()), netCurvature = vi.fn(async (_n: NetData, g: [number, number]) => grid(g));
    const { vp, cage, preview } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet, netCurvature }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    expect(faceNet).toHaveBeenCalledWith('F2.C1', expect.objectContaining({ degreeU: 3, spansU: 2 }));
    expect(netCurvature).toHaveBeenCalledWith(expect.anything(), REST_GRID);
    expect(cage.at(-1)!.shape!.points).toHaveLength(9);
    expect(preview.at(-1)!.colors!.length).toBe(REST_GRID[0] * REST_GRID[1] * 3);
    expect(store.view.value).toMatchObject({ state: 'ok', size: [3, 3], degree: [2, 2], moved: false });
  });
  it('a drag asks for the moved net on the coarse grid, the release on the fine one, and the panel says it moved', async () => {
    const store = createNetStore(); store.on.value = true;
    const netCurvature = vi.fn(async (_n: NetData, g: [number, number]) => grid(g));
    const { vp, cage, preview } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet: async () => net(), netCurvature }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    const sink = cage.at(-1)!.sink as Sink;
    netCurvature.mockClear();
    sink.drag.move([4], [0, 0, 2]);
    await flush();
    expect(netCurvature).toHaveBeenCalledTimes(1);
    const [movedNet, g] = netCurvature.mock.calls[0]!;
    expect(g).toEqual(DRAG_GRID);
    expect(movedNet.points[4]).toEqual([1, 1, 2]);
    expect(preview.at(-1)!.colors!.length).toBe(DRAG_GRID[0] * DRAG_GRID[1] * 3);
    expect(store.view.value.dragging).toBe(true);
    await act(async () => { await sink.drag.end([4], [0, 0, 2]); });
    expect(netCurvature.mock.calls.at(-1)![1]).toEqual(REST_GRID);
    expect(store.view.value).toMatchObject({ moved: true, dragging: false });
  });
  it('while a step is being answered only the latest later step is asked (latest wins)', async () => {
    const store = createNetStore(); store.on.value = true;
    let release: (() => void) | null = null;
    const netCurvature = vi.fn((_n: NetData, g: [number, number]) => new Promise<NetGridData>((res) => { if (g === DRAG_GRID) release = () => res(grid(g)); else res(grid(g)); }));
    const { vp, cage } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet: async () => net(), netCurvature }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    const sink = cage.at(-1)!.sink as Sink;
    netCurvature.mockClear();
    sink.drag.move([4], [0, 0, 1]);
    sink.drag.move([4], [0, 0, 2]);
    sink.drag.move([4], [0, 0, 3]);
    await flush();
    expect(netCurvature).toHaveBeenCalledTimes(1);
    release!();
    await flush();
    expect(netCurvature).toHaveBeenCalledTimes(2);
    expect(netCurvature.mock.calls[1]![0].points[4]).toEqual([1, 1, 3]);
  });
  it('a refused face shows the words and draws nothing; no single face shows the hint', async () => {
    const store = createNetStore(); store.on.value = true;
    const { vp, cage } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet: async () => ({ error: 'surfaceNetNotExact', detail: 'x' }), netCurvature: async () => grid(REST_GRID) }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    expect(store.view.value.state).toBe('refused');
    expect(store.view.value.text).toMatch(/no exact net/);
    expect(cage.filter((c) => c.shape)).toHaveLength(0);
    cleanup();
    render(<Probe host={{ revision: 0, faceNet: async () => net(), netCurvature: async () => grid(REST_GRID) }} store={store} face={null} vp={vp} />);
    await flush();
    expect(store.view.value.state).toBe('hint');
  });
  it('turning it off or leaving takes the points and the picture away; a sketch in progress blocks it', async () => {
    const store = createNetStore(); store.on.value = true;
    const { vp, cage, preview } = fakeViewport();
    const faceNet = vi.fn(async () => net());
    const r = render(<Probe host={{ revision: 0, faceNet, netCurvature: async (_n, g) => grid(g) }} store={store} face="F2.C1" vp={vp} />);
    await flush();
    r.unmount();
    expect(cage.at(-1)!.shape).toBeNull();
    expect(preview.at(-1)).toBeNull();
    faceNet.mockClear();
    render(<Probe host={{ revision: 0, faceNet, netCurvature: async (_n, g) => grid(g) }} store={store} face="F2.C1" vp={vp} blocked />);
    await flush();
    expect(faceNet).not.toHaveBeenCalled();
  });
});

describe('useNetEdit: a Freeform net', () => {
  /** A 5 x 5 Freeform net (degree 3, 2 spans), flat. */
  const ffNet = (): NetData => {
    const points: V3[] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) points.push([i * 10, j * 10, 0]);
    const k = [0, 0, 0, 0, 1, 2, 2, 2, 2];
    return { face: 'F2.S.top', kind: 'bspline', degree: [3, 3], knots: [k, k], size: [5, 5], points, weights: null, ties: [], exact: true, freeform: { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 } };
  };
  it('offers "Keep as Freeform" once an inner point has moved, and keeping adds the feature', async () => {
    const store = createNetStore(); store.on.value = true;
    const keep = vi.fn(async () => true);
    const { vp, cage } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet: async () => ffNet(), netCurvature: async (_n: NetData, g: [number, number]) => grid(g), keepAsFreeform: keep }} store={store} face="F2.S.top" vp={vp} />);
    await flush();
    expect(store.view.value).toMatchObject({ state: 'ok', freeform: { degreeU: 3, spansU: 2 }, ringHeld: true });
    expect(store.keeper.value).toBeNull();
    const sink = cage.at(-1)!.sink as Sink;
    await act(async () => { await sink.drag.end([12], [0, 0, 3]); });
    expect(store.keeper.value).not.toBeNull();
    await act(async () => { await store.keeper.value!(); });
    expect(keep).toHaveBeenCalledWith([{ op: 'add', feature: { type: 'freeform', faces: ['F2.S.top'], degreeU: 3, degreeV: 3, spansU: 2, spansV: 2, edits: [{ points: [[2, 2]], dx: 0, dy: 0, dz: 3 }] } }]);
  });
  it('a ring point does not move and offers nothing to keep', async () => {
    const store = createNetStore(); store.on.value = true;
    const { vp, cage } = fakeViewport();
    render(<Probe host={{ revision: 0, faceNet: async () => ffNet(), netCurvature: async (_n: NetData, g: [number, number]) => grid(g), keepAsFreeform: async () => true }} store={store} face="F2.S.top" vp={vp} />);
    await flush();
    const sink = cage.at(-1)!.sink as Sink;
    await act(async () => { await sink.drag.end([0, 4, 20], [5, 5, 5]); });
    expect(store.keeper.value).toBeNull();
  });
  it('the face\'s own net offers no Keep, and a change of the settings reads the net again with them', async () => {
    const store = createNetStore(); store.on.value = true;
    const faceNet = vi.fn(async () => net());
    const { vp, cage } = fakeViewport();
    const host = { revision: 0, faceNet, netCurvature: async (_n: NetData, g: [number, number]) => grid(g), keepAsFreeform: async () => true };
    const r = render(<Probe host={host} store={store} face="F2.C1" vp={vp} />);
    await flush();
    await act(async () => { await (cage.at(-1)!.sink as Sink).drag.end([4], [0, 0, 1]); });
    expect(store.keeper.value).toBeNull();
    faceNet.mockClear();
    store.settings.value = { degreeU: 3, degreeV: 3, spansU: 4, spansV: 2 };
    r.rerender(<Probe host={host} store={store} face="F2.C1" vp={vp} />);   // the app re-renders on a signal; the probe does not
    await flush();
    expect(faceNet).toHaveBeenCalledWith('F2.C1', { degreeU: 3, degreeV: 3, spansU: 4, spansV: 2 });
  });
});
