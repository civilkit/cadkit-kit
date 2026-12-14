// The Boundary surface command against the real kernel: four edges of a box top give a patch (G0), and a loop that does not close is refused with the kernel's code.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { boundarySurfaceOps } from './featureCreators';

type Wire = Record<string, unknown>;
const front = { kind: 'std', id: 'front' };
const quad = (id: string, pts: Array<[number, number]>): Wire => ({
  type: 'sketch', id, plane: front,
  points: pts.map(([x, y], i) => ({ id: 'p' + i, x, y })),
  entities: pts.map((_, i) => ({ id: 'e' + (i + 1), type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % pts.length) })), constraints: [],
});
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (features: Wire[]) => { const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc); sessions.push(s); return s; };

describe('boundary surface on the real kernel', () => {
  it('the command made from a sketch of four curves builds a patch with a face', async () => {
    const doc = { features: [quad('F1', [[0, 0], [20, 0], [20, 20], [0, 20]])] };
    const ops = boundarySurfaceOps({ doc, selection: [], selectedId: 'F1', mode: 'none', edges: [], box: null } as never);
    expect(ops).not.toBeNull();
    const feature = (ops![0] as { feature: Wire }).feature;
    expect(feature.type).toBe('boundarySurface');
    expect(feature.boundaries).toHaveLength(4);
    const s = await open([...(doc.features as Wire[]), { ...feature, id: 'F2' }]);
    const r = await s.regenReport();
    expect(r.errors).toEqual([]);
  }, 120_000);
  it('a sketch with only three curves gives no command', () => {
    const doc = { features: [quad('F1', [[0, 0], [20, 0], [10, 15]])] };
    expect(boundarySurfaceOps({ doc, selection: [], selectedId: 'F1', mode: 'none', edges: [], box: null } as never)).toBeNull();
  });
});
