import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/preact';
import { useFreeformNet, type FreeformNetDeps } from './useFreeformNet';
import type { NetData, V3 } from './netEdit';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const ff = (): NetData => {
  const points: V3[] = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) points.push([i, j, 0]);
  return { face: 'F2.S.top', kind: 'bspline', degree: [3, 3], knots: [[0, 0, 0, 0, 1, 2, 2, 2, 2], [0, 0, 0, 0, 1, 2, 2, 2, 2]], size: [5, 5], points, weights: null, ties: [], exact: true, freeform: { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 } };
};
type Sink = { drag: { end(ids: number[], d: V3): Promise<void> } };
function Probe(p: { d: FreeformNetDeps }) { useFreeformNet(p.d); return null; }
const later = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

describe('useFreeformNet', () => {
  it('draws the net of the single face of an open Freeform editor, and a dragged inner point becomes an edit in the draft', async () => {
    const cage: Array<{ shape: { points: V3[] } | null; sink: unknown }> = [];
    const patch = vi.fn(), faceNet = vi.fn(async () => ff());
    const d: FreeformNetDeps = { host: { faceNet }, vp: () => ({ setCage: (shape, sink) => { cage.push({ shape: shape as never, sink }); }, setCagePreview: () => {} }), eff: { type: 'freeform', faces: ['F2.S.top'], edits: [] }, patch };
    render(<Probe d={d} />);
    await later();
    expect(faceNet).toHaveBeenCalledWith('F2.S.top', { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 });
    expect(cage.at(-1)!.shape!.points).toHaveLength(25);
    await act(async () => { await (cage.at(-1)!.sink as Sink).drag.end([12], [0, 0, 3]); });
    expect(patch).toHaveBeenCalledWith({ edits: [{ points: [[2, 2]], dx: 0, dy: 0, dz: 3 }] });
    await act(async () => { await (cage.at(-1)!.sink as Sink).drag.end([0], [0, 0, 3]); });   // a ring point: nothing new
    expect(patch).toHaveBeenCalledTimes(2);
    expect(patch.mock.calls[1]![0]).toEqual({ edits: [] });
  });
  it('draws nothing for no editor, two faces, or a refused face, and says why', async () => {
    const faceNet = vi.fn(async () => ({ error: 'rebuildPeriodicFace' }));
    const setCage = vi.fn(), report = vi.fn();
    const vp = () => ({ setCage, setCagePreview: () => {} });
    render(<Probe d={{ host: { faceNet }, vp, eff: null, patch: () => {} }} />);
    render(<Probe d={{ host: { faceNet }, vp, eff: { faces: ['a', 'b'] }, patch: () => {} }} />);
    await later();
    expect(faceNet).not.toHaveBeenCalled();
    render(<Probe d={{ host: { faceNet }, vp, eff: { faces: ['F1.C'] }, patch: () => {}, report }} />);
    await later();
    expect(report).toHaveBeenLastCalledWith('rebuildPeriodicFace');
    expect(setCage.mock.calls.every((c) => c[0] === null)).toBe(true);
  });
});
