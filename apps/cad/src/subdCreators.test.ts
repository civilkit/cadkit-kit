import { describe, expect, it } from 'vitest';
import type { Ctx } from './featureCommands';
import { subd } from '@ck/part-model';
import { fmtDeviation, subdBallOps, subdBoxOps, subdCylinderOps, subdReport, subdSize } from './subdCreators';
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
