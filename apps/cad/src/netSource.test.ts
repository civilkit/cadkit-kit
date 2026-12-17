import { describe, expect, it, vi } from 'vitest';
import { faceNetOf } from './netSource';

const reply = (extra: Record<string, unknown> = {}) => {
  const points: number[][] = [];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) points.push([i, j, 0]);
  const k = [0, 0, 0, 0, 1, 2, 2, 2, 2];
  return { face: 'F2.S.top', kind: 'bspline', degree: [3, 3], knots: [k, k], size: [5, 5], points, weights: null, ...extra };
};
const S = { degreeU: 3, degreeV: 3, spansU: 2, spansV: 2 };

describe('which net the Control net shows', () => {
  it('the Freeform net first, asked with the settings', async () => {
    const ask = vi.fn(async (m: { type: string }) => (m.type === 'freeformNet' ? reply({ spans: [2, 2] }) : { error: 'x' }));
    const r = await faceNetOf(ask, 'F2.S.top', S);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith({ type: 'freeformNet', face: 'F2.S.top', ...S });
    expect(r).toMatchObject({ face: 'F2.S.top', freeform: S, exact: true });
  });
  it('the face\'s own net when the Freeform net is refused, with the reason', async () => {
    const ask = vi.fn(async (m: { type: string }) => (m.type === 'freeformNet' ? { error: 'rebuildPeriodicFace', detail: 'd' } : reply({ ties: [], exact: true })));
    const r = await faceNetOf(ask, 'F1.C1', S) as { freeform?: unknown; freeformRefusal?: { error: string } };
    expect(r.freeform).toBeUndefined();
    expect(r.freeformRefusal?.error).toBe('rebuildPeriodicFace');
  });
  it('a kernel without freeformNet (it throws or answers an error) still shows the face\'s own net', async () => {
    const own = async (m: { type: string }) => { if (m.type === 'freeformNet') throw new Error('unknown message'); return reply(); };
    expect(await faceNetOf(own, 'F1', S)).toMatchObject({ size: [5, 5] });
  });
  it('both refused: the face\'s own net refusal', async () => {
    const ask = async (m: { type: string }) => (m.type === 'freeformNet' ? { error: 'rebuildFailed' } : { error: 'surfaceNetNotExact', kind: 'sweep' });
    expect(await faceNetOf(ask, 'F1', S)).toMatchObject({ error: 'surfaceNetNotExact' });
  });
});
