import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { Session } from '@ck/session';
import { partOfStep, type SldprtKernel, type SldprtPartResult } from './sldprtImport';
import { importAssembly } from './sldasmImport';
import { chainAssembly, hingeAssembly } from './sldasmFixture';

const WASM = process.env.CK_WASM!;
let kernel: Awaited<ReturnType<typeof createWorkerKernel>> | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const k = async (): Promise<SldprtKernel> => (kernel ??= await createWorkerKernel(WASM)) as unknown as SldprtKernel;

async function boxPart(name: string): Promise<SldprtPartResult> {
  const kk = await k();
  const doc = { format: 'ck-part', version: 1, name, seq: 3, rollback: null, counters: {}, features: [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }, { id: 'c', x: 20, y: 10 }, { id: 'd', x: 0, y: 10 }],
      entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 }] };
  await kk.request({ type: 'regen', tag: 'box', part: doc, opts: { noView: true } });
  const step = await kk.request({ type: 'step', tag: 'box', name });
  return { ok: true, part: await partOfStep(step.result as string, name) } as unknown as SldprtPartResult;
}
const file = (name: string) => ({ name, bytes: async () => new Uint8Array([1]) });

describe('a mated SolidWorks assembly moves', () => {
  it('becomes a hinge that turns about its axis and nothing else', async () => {
    const r = await importAssembly(await k(), hingeAssembly(), [file('Base.SLDPRT'), file('Arm.SLDPRT')], { joints: true, convert: (_b, n) => boxPart(n) });
    if (!r.ok) throw new Error(r.message);
    expect(r.joints).toBe(1);
    const s = await Session.open(r.part);
    try {
      expect((await s.regenReport()).errors).toEqual([]);
      const mate = (r.part as unknown as { features: Array<{ type: string; id: string; kind?: string }> }).features.find((f) => f.type === 'mate')!;
      expect(mate.kind).toBe('revolute');
      const turned = await s.solvePoses([{ [mate.id]: 90 }]);
      expect(JSON.stringify(turned)).not.toContain('mateConflict');
    } finally { await s.close(); }
  });

  it('a chain of hinges: turning the first carries the part on the second', async () => {
    const r = await importAssembly(await k(), chainAssembly(5), [file('Base.SLDPRT'), file('Pan.SLDPRT'), file('Tilt.SLDPRT')], { joints: true, convert: (_b, n) => boxPart(n) });
    if (!r.ok) throw new Error(r.message);
    expect(r.joints).toBe(2);
    const s = await Session.open(r.part);
    try {
      const first = (r.part as unknown as { features: Array<{ type: string; id: string; a?: { component: string }; b?: { component: string } }> }).features.find((f) => f.type === 'mate' && f.b!.component === 'F1')!;
      const solved = (await s.solvePoses([{ [first.id]: 90 }])) as unknown as { poses: Array<{ ok: boolean; places: Array<{ id: string; place: { o: number[] } }> }> };
      expect(solved.poses[0]!.ok).toBe(true);
      const tilt = solved.poses[0]!.places.find((p) => p.id === 'F3')!.place.o;
      // the tilt stood at (8, 0); a quarter turn of the pan about (5, 5) takes it to (10, 8)
      expect([Math.round(tilt[0]!), Math.round(tilt[1]!)]).toEqual([10, 8]);
    } finally { await s.close(); }
  });
});
