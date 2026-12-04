// The kernel puts an offset plane from a face at the signed distance: positive away from the part, negative into it, so a sketch on it can be
// "5 mm below the top face" in one step.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { offsetPlaneFeature } from './sketchOffset';

const WASM = process.env.CK_WASM;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const pt = (id: string, x: number, y: number) => ({ id, x, y });

describe.skipIf(!WASM)('a sketch on a plane offset from a face, against the real kernel', () => {
  for (const [off, z] of [[5, 15], [-5, 5]] as const) {
    it(`offset ${off} from the top face of a 10 mm block: the sketch plane is at z = ${z}`, async () => {
      kernel ??= await createWorkerKernel(WASM!);
      const part = { format: 'ck-part', version: 1, name: 'p', features: [
        { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [pt('a', 0, 0), pt('b', 20, 0), pt('c', 20, 10), pt('d', 0, 10)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 })), constraints: [] },
        { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
        { id: 'F3', ...offsetPlaneFeature('F2.C1', off) },
        { type: 'sketch', id: 'F4', plane: { kind: 'feature', id: 'F3' }, points: [pt('a', 0, 0), pt('b', 5, 0)], entities: [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }], constraints: [] },
      ] };
      const r = await kernel.request({ type: 'regen', tag: `off${off}`, part });
      const res = r.result as { errors: unknown[]; sketches: Array<[string, { frame: { o: number[] } }]> };
      expect(res.errors).toEqual([]);
      expect(res.sketches.find((s) => s[0] === 'F4')![1].frame.o[2]).toBeCloseTo(z, 9);
    }, 60_000);
  }
});
