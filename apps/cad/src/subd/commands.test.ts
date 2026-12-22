import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { subdCmdApi, subdCommands, SUBD_COMMAND_IDS } from './commands';
import { PIES } from '../pieMenu';
import { deleteFaceOps, creasedEdges } from './edit';
import { subd } from '@ck/part-model';

afterEach(() => { subdCmdApi.value = null; });

describe('the Edit SubD commands', () => {
  it('are all off, each with the reason, until a SubD feature is open for editing', () => {
    for (const c of subdCommands()) {
      expect(c.enabled?.(), c.id).toBe(false);
      expect(c.why?.(), c.id).toMatch(/Select a SubD feature/);
    }
  });
  it('ask the open feature: off with its reason, or on and run', () => {
    const run = vi.fn();
    subdCmdApi.value = { why: (c) => (c === 'crease' ? null : `needs ${c}`), run };
    const cmds = subdCommands();
    const crease = cmds.find((c) => c.id === 'subd-crease')!, loop = cmds.find((c) => c.id === 'subd-insert-loop')!;
    expect(crease.enabled?.()).toBe(true); expect(crease.why?.()).toBeUndefined();
    expect(loop.enabled?.()).toBe(false); expect(loop.why?.()).toBe('needs insert-loop');
    crease.run?.();
    expect(run).toHaveBeenCalledWith('crease');
  });
  it('the SubD pie lists only these commands, at most 8, and none twice', () => {
    const pie = PIES.find((p) => p.id === 'pie-subd')!;
    expect(pie.items.length).toBeLessThanOrEqual(8);
    expect(new Set(pie.items).size).toBe(pie.items.length);
    for (const id of pie.items) expect(SUBD_COMMAND_IDS, id).toContain(id);
  });
});

describe('delete faces and creased edges', () => {
  const box = { id: 'F1', type: 'subd', op: 'add', cage: subd.boxCage([20, 20, 20], [2, 2, 2]), creases: [[0, 1]] as never, corners: [] };
  const opsOf = (r: { ops: unknown[] | null }) => (r.ops![0] as { feature: Record<string, unknown> }).feature;
  it('deleting a face of a solid opens the cage, so it becomes a sheet', () => {
    const r = deleteFaceOps(box as never, [0]);
    expect(r.problem).toBeNull();
    const g = opsOf(r) as { op: string; cage: { faces: unknown[] } };
    expect(g.op).toBe('surface');
    expect(g.cage.faces.length).toBe(box.cage.faces.length - 1);
  });
  it('a sheet stays a sheet, a mirrored half becomes one, and a skin keeps its operation', () => {
    expect((opsOf(deleteFaceOps({ ...box, op: 'surface' } as never, [0])) as { op: string }).op).toBe('surface');
    expect((opsOf(deleteFaceOps({ ...box, op: 'newBody', symmetry: {} } as never, [0])) as { op: string }).op).toBe('surface');
    expect((opsOf(deleteFaceOps({ ...box, op: 'newBody', thickness: { t: 2, side: 'back' } } as never, [0])) as { op: string }).op).toBe('newBody');
  });
  it('picking nothing, picking every face, and a face another feature points at are refused with a sentence', () => {
    expect(deleteFaceOps(box as never, []).problem).toMatch(/Pick one or more faces/);
    expect(deleteFaceOps(box as never, box.cage.faces.map((_, i) => i)).problem).toMatch(/every face/);
    const ids = subd.faceIdsOf(box.cage);
    const r = deleteFaceOps(box as never, [0], new Map([[ids[0]!, ['F7']]]));
    expect(r.ops).toBeNull();
    expect(r.problem).toMatch(/F7/);
  });
  it('the creased edges are the edges of the creases', () => {
    expect(creasedEdges(box as never)).toEqual([[0, 1]]);
    expect(creasedEdges({ ...box, creases: [] } as never)).toEqual([]);
  });
});
