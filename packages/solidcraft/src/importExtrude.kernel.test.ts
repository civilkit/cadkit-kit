// Two SolidCraft extrude forms (kit triage 12-22 row 7): profiles named by their index in the sketch's profile list, and a two-sided extrude
// whose first side is Through All. Synthetic documents, with the volumes worked out by hand.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { importSolidcraftDocument } from './import';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close())); });
const run = async (features: unknown[]) => {
  const r = await importSolidcraftDocument({ format: 'solidcraft/30', units: 'mm', params: [], features }, 'x');
  const s = await Session.open(r.part as unknown as PartDoc);
  sessions.push(s);
  return { r, errors: (await s.verify()).regen.errors, volume: (await s.facts()).volume! };
};
const sketch = (id: number, points: Array<[number, number]>, curves: unknown[]) => ({ id, name: `S${id}`, type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { constraints: [], points: points.map((pos, i) => ({ id: `p${i}`, pos })), curves } });
const line = (id: string, a: number, b: number) => ({ id, type: 'line', a, b, construction: false });
const extrude = (id: number, sk: number, over: Record<string, unknown> = {}) => ({ id, name: `E${id}`, type: 'extrude', suppressed: false, sketch: sk, profiles: { type: 'all' }, operation: 'new_body', extent: { convention: 'total_distance', direction: 'positive', distance: '5' }, ...over });
/** A square 0..10 (l1-l4) with a line across it at x = 3, and a circle r 1 inside the larger part. */
const split = sketch(1, [[0, 0], [10, 0], [10, 10], [0, 10], [3, -1], [3, 11], [6, 5]], [line('l1', 0, 1), line('l2', 1, 2), line('l3', 2, 3), line('l4', 3, 0), line('l5', 4, 5), { id: 'c1', type: 'circle', c: 6, r: 1, construction: false }]);

describe('SolidCraft extrude forms against the kernel', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  it('profiles by index: the listed regions only, holes and shared sides as the sketch has them', async () => {
    const one = async (indices: number[]) => run([split, extrude(2, 1, { profiles: { type: 'indices', indices } })]);
    for (const [indices, area] of [[[0], 70 - Math.PI], [[1], 30], [[2], Math.PI], [[0, 2], 70], [[0, 1, 2], 100]] as Array<[number[], number]>) {
      const g = await one(indices);
      expect(g.errors).toEqual([]);
      expect(g.volume, String(indices)).toBeCloseTo(area * 5, 4);
    }
  });
  it('Through All one way and a distance the other cuts both sides', async () => {
    // a block 10 x 10 from z = -20 to 20 and a 2 x 2 cut from the XY plane: through all upwards (20) and 3 the other way
    const block = [sketch(1, [[0, 0], [10, 0], [10, 10], [0, 10]], [line('l1', 0, 1), line('l2', 1, 2), line('l3', 2, 3), line('l4', 3, 0)]),
      extrude(2, 1, { extent: { convention: 'total_distance', direction: 'symmetric', distance: '40' } }),
      sketch(3, [[4, 4], [6, 4], [6, 6], [4, 6]], [line('l1', 0, 1), line('l2', 1, 2), line('l3', 2, 3), line('l4', 3, 0)])];
    for (const direction of ['positive', 'negative']) {
      const g = await run([...block, extrude(4, 3, { operation: 'cut', extent: { convention: 'total_distance', direction, distance: '10', distance2: '3', through_all: true } })]);
      expect(g.errors).toEqual([]);
      expect(g.r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'converted']);
      expect(g.volume, direction).toBeCloseTo(4000 - 4 * (20 + 3), 4);
    }
  });
});
