import { describe, expect, it } from 'vitest';
import type { Ctx } from './featureCommands';
import { subd } from '@ck/part-model';
import { canSubdPanel, fmtDeviation, panelSections, subdBallOps, subdBoxOps, subdCylinderOps, subdPanelOps, subdReport, subdSize } from './subdCreators';
import { subdNote, subdNotes } from './useSubdNotes';
import { featureRows } from './treeModel';

const ctx = (over: Partial<Ctx> = {}): Ctx => ({ doc: { features: [] } as never, selection: [], mode: 'face', box: { min: [0, 0, 0], max: [40, 25, 10] }, edges: [], ...over });
const one = (ops: unknown): Record<string, unknown> => ((ops as Array<{ feature: Record<string, unknown> }>)[0]).feature;

describe('SubD creators', () => {
  it('box, ball and cylinder: one subd feature with a closed cage, sized from the body (20 mm without one); none without a document', () => {
    expect(subdSize(ctx())).toBe(20);
    expect(subdSize(ctx({ box: null }))).toBe(20);
    for (const ops of [subdBoxOps, subdBallOps, subdCylinderOps]) {
      const f = one(ops(ctx()));
      expect(f).toMatchObject({ type: 'subd', op: 'add', level: 1 });
      expect(subd.checkCage(f.cage as subd.SubdCage)).toEqual([]);
      expect(ops(ctx({ doc: null }))).toBeNull();
    }
    const box = one(subdBoxOps(ctx())).cage as subd.SubdCage;
    expect(box.faces.length).toBe(24);
    expect(Math.max(...box.points.map((p) => p[0]))).toBe(10);
  });

  it('the conversion report reads into a tree note that never calls an approximation exact', () => {
    const result = { subd: [{ id: 'F1', level: 1, faces: 24, exactFaces: 0, maxDeviation: 0.03462, normalJumpDeg: 2.45 }, { id: 'F2', level: 1, faces: 192, exactFaces: 192, maxDeviation: 0, normalJumpDeg: 0 }] };
    expect(subdReport(result, 'F1')?.faces).toBe(24);
    expect(subdReport(result, 'F9')).toBeNull();
    expect(subdReport(null, 'F1')).toBeNull();
    expect(subdNote(result.subd[0])).toBe('24 faces, 0 exact, max deviation 0.035 mm');
    expect(subdNote(result.subd[1])).toBe('192 faces, all exact');
    expect(fmtDeviation(1.2e-5)).toBe('1.2e-5');
    const notes = subdNotes(result.subd);
    const rows = featureRows({ features: [{ id: 'F1', type: 'subd' }] }, notes);
    expect(rows[0].note).toBe('24 faces, 0 exact, max deviation 0.035 mm');
  });
});

describe('SubD panel from sections', () => {
  const sk = (id: string, y0: number) => ({ id, type: 'sketch', points: [{ id: 'p1', x: 0, y: y0 }, { id: 'p2', x: 10, y: y0 }, { id: 'p3', x: 20, y: y0 + 4 }], entities: [{ id: 'e1', type: 'line', p1: 'p1', p2: 'p2' }, { id: 'e2', type: 'line', p1: 'p2', p2: 'p3' }] });
  const frames: Record<string, { o: [number, number, number]; x: [number, number, number]; y: [number, number, number]; z: [number, number, number] }> = {
    S1: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, S2: { o: [15, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }, S3: { o: [30, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] },
  };
  const pc = (ids: string[], over: Partial<Ctx> = {}): Ctx => ctx({ doc: { features: [sk('S1', 0), sk('S2', 1), sk('S3', 2), { id: 'F9', type: 'extrude' }] } as never, selectedIds: ids, sketchFrame: (id) => frames[id] ?? null, ...over });
  it('needs two or more selected sketches that each hold an open chain and are on screen', () => {
    expect(canSubdPanel(pc(['S1']))).toBe(false);
    expect(canSubdPanel(pc([]))).toBe(false);
    expect(canSubdPanel(pc(['S1', 'F9']))).toBe(false);   // a feature that is not a sketch does not count
    expect(canSubdPanel(pc(['S1', 'S2']))).toBe(true);
    expect(canSubdPanel(pc(['S1', 'S2'], { sketchFrame: () => null }))).toBe(false);
    expect(canSubdPanel(pc(['S1', 'S2'], { doc: null }))).toBe(false);
    expect(panelSections(pc(['S2', 'S1', 'S3']))!.ids).toEqual(['S2', 'S1', 'S3']);   // the order picked
  });
  it('makes one open sheet feature that remembers its sections, with an open cage the kernel accepts as a sheet', () => {
    const f = one(subdPanelOps(pc(['S1', 'S2', 'S3'])));
    expect(f).toMatchObject({ type: 'subd', op: 'surface', level: 1, source: { kind: 'sections', sections: [{ sketch: 'S1' }, { sketch: 'S2' }, { sketch: 'S3' }], pointsPerSection: 7, interpolate: true } });
    const cage = f.cage as subd.SubdCage;
    expect(subd.checkCage(cage, { open: true })).toEqual([]);
    expect(subd.checkCage(cage)).not.toEqual([]);
    expect(cage.points).toHaveLength(21);
    expect(subdPanelOps(pc(['S1']))).toBeNull();
  });
});

