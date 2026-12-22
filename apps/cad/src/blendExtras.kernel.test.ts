// The offsets and the setback the editor writes change the blend as they say on the real kernel.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { edgeRefs } from './featureCommands';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close())); });
const box = [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }, { id: 'c', x: 20, y: 20 }, { id: 'd', x: 0, y: 20 }], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }, { id: 'e2', type: 'line', p1: 'b', p2: 'c' }, { id: 'e3', type: 'line', p1: 'c', p2: 'd' }, { id: 'e4', type: 'line', p1: 'd', p2: 'a' }], constraints: [] },
  { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 },
];
const open = async (features: unknown[]) => { const s = await Session.open({ format: 'ck-part', version: 1, name: 'b', features } as unknown as PartDoc); sessions.push(s); return s; };
const build = async (blend: Record<string, unknown>) => {
  const base = await open(box);
  const edges = (await base.bodyForView())!.edges;
  const s = await open([...box, { id: 'F3', edges: edgeRefs([edges[0].key!], edges as never), ...blend }]);
  return { errors: (await s.verify()).regen.errors, removed: 8000 - (await s.facts()).volume! };
};

describe('variable chamfer', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('runs from one distance to the other along the edge', async () => {
    const v = await build({ type: 'chamfer', chamferType: 'variable', startDistance: 4, endDistance: 1 });
    expect(v.errors).toEqual([]);
    // the section is d² / 2 with d linear from 4 to 1: ∫ = L (d0² + d0 d1 + d1²) / 6
    expect(v.removed).toBeCloseTo((20 * (16 + 4 + 1)) / 6, 2);
  });
});

describe('partial blends', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('offsets shorten a fillet and a chamfer', async () => {
    for (const [blend, section] of [[{ type: 'fillet', radius: 2 }, 4 - Math.PI], [{ type: 'chamfer', chamferType: 'equal', distance: 2 }, 2]] as Array<[Record<string, unknown>, number]>) {
      const whole = await build(blend), part = await build({ ...blend, startOffset: 5, endOffset: 3 });
      expect(whole.errors).toEqual([]);
      expect(part.errors).toEqual([]);
      expect(whole.removed).toBeCloseTo(section * 20, 2);
      expect(part.removed).toBeCloseTo(section * 12, 1);
    }
  });
});
