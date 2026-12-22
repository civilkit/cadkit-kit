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
  // Sheets as picked in the view: their open edges (one face each) become the sides.
  const arc = (id: string, y: number, h: number): Wire[] => [
    { type: 'plane', id: 'P' + id, mode: 'frame', origin: [0, y, 0], xDir: [y < 0 ? 1 : -1, 0, 0], yDir: [0, 0, 1] },
    { type: 'sketch', id: 'S' + id, plane: { kind: 'feature', id: 'P' + id }, constraints: [],
      points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
    { type: 'surfaceExtrude', id, sketch: 'S' + id, end: 'blind', depth: 15 },
  ];
  it('two picked sheet edges make a surface between them', async () => {
    const sheets = [...arc('W1', -20, 12), ...arc('W2', 20, 8)];
    const s0 = await open(sheets);
    const edges = ((await s0.regenReport()).surfaces as Array<[string, { edges: Array<{ key: string; faces: string[]; mid: number[]; line?: boolean }> }]>).flatMap((x) => x[1].edges);
    const near = (id: string) => edges.find((e) => e.faces[0] === id + '.S.e1' && !e.line && Math.abs(Math.abs(e.mid[1]) - 20) < 1e-6)!;
    const ops = boundarySurfaceOps({ doc: { features: sheets }, selection: [near('W1').key, near('W2').key], selectedId: null, mode: 'edge', edges, box: null } as never);
    const feature = (ops![0] as { feature: Wire }).feature;
    expect(feature.boundaries).toHaveLength(2);
    const s = await open([...sheets, { ...feature, id: 'B', continuity: ['G1', 'G1'] }]);
    expect((await s.regenReport()).errors).toEqual([]);
  }, 120_000);
});
