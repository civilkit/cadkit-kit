// The Intersect operation against the real kernel (on kernel main since 553dd0af): runs with the wasm of CK_WASM, or the one named by CK_WASM_INTERSECT.
import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { opPatch } from './extrudeOp';

const WASM = process.env.CK_WASM_INTERSECT ?? process.env.CK_WASM;
type Kernel = Awaited<ReturnType<typeof createWorkerKernel>>;
let kernel: Kernel | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const pt = (id: string, x: number, y: number) => ({ id, x, y });
const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({ type: 'sketch', id, plane: { kind: 'std', id: 'front' }, points: [pt('a', x0, y0), pt('b', x1, y0), pt('c', x1, y1), pt('d', x0, y1)], entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([i, p1, p2]) => ({ id: i, type: 'line', p1, p2 })), constraints: [] });
const part = (second: Record<string, unknown>, x1 = 30) => ({ format: 'ck-part', version: 1, name: 'p', features: [
  rect('F1', 0, 0, 20, 20), { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
  rect('F3', 10, 0, x1, 20), { type: 'extrude', id: 'F4', sketch: 'F3', end: 'blind', depth: 10, ...second },
] });

describe.skipIf(!WASM)('Extrude with the Intersect operation, against the real kernel', () => {
  const run = async (second: Record<string, unknown>, tag: string, x1?: number) => {
    kernel ??= await createWorkerKernel(WASM!);
    const r = await kernel.request({ type: 'regen', tag, part: part(second, x1) });
    const m = await kernel.request({ type: 'massProps', tag });
    return { errors: (r.result as { errors: Array<[string, { code: string }]> }).errors, volume: (m.result as { volume?: number } | undefined)?.volume };
  };
  it('keeps only the volume the profile and the body share (10 x 20 x 10 = 2000), through the patch the Operation control writes', async () => {
    const patch = opPatch('intersect', {}, new Set()) as Record<string, unknown>;
    const r = await run({ op: patch.op, flip: true }, 'int-ok');
    expect(r.errors).toEqual([]);
    expect(r.volume!).toBeCloseTo(2000, 6);
  }, 120_000);
  it('a profile that shares no volume is refused with intersectNoOverlap (the app offers Flip and says why)', async () => {
    const r = await run({ op: 'intersect', flip: false }, 'int-none', 30);   // the profile is extruded away from the body
    expect(r.errors.find(([id]) => id === 'F4')?.[1].code).toBe('intersectNoOverlap');
  }, 120_000);
});
