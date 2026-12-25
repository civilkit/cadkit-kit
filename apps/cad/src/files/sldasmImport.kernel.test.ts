import { afterAll, describe, expect, it } from 'vitest';
import { createWorkerKernel } from '@ck/kernel-client/node';
import { Session } from '@ck/session';
import { partOfStep, type SldprtKernel, type SldprtPartResult } from './sldprtImport';
import { importAssembly, readAssembly } from './sldasmImport';
import { syntheticAssembly } from './sldasmFixture';

const WASM = process.env.CK_WASM!;
let kernel: Awaited<ReturnType<typeof createWorkerKernel>> | null = null;
afterAll(async () => { await kernel?.close().catch(() => {}); });
const k = async (): Promise<SldprtKernel> => (kernel ??= await createWorkerKernel(WASM)) as unknown as SldprtKernel;

/** Stands in for reading a .SLDPRT (none can be shipped): a 20 x 10 x 5 box taken through STEP as the real read is. */
async function boxPart(name: string): Promise<SldprtPartResult> {
  const kk = await k();
  const doc = { format: 'ck-part', version: 1, name, seq: 3, rollback: null, counters: {}, features: [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 20, y: 0 }, { id: 'c', x: 20, y: 10 }, { id: 'd', x: 0, y: 10 }],
      entities: ['ab', 'bc', 'cd', 'da'].map((s, i) => ({ type: 'line', id: 'e' + (i + 1), p1: s[0], p2: s[1] })), constraints: [] },
    { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 }] };
  await kk.request({ type: 'regen', tag: 'box', part: doc, opts: { noView: true } });
  const step = await kk.request({ type: 'step', tag: 'box', name });
  return { ok: true, part: await partOfStep(step.result as string, name) } as unknown as SldprtPartResult;
}
const file = (name: string) => ({ name, bytes: async () => new Uint8Array([1]) });

describe('SolidWorks assembly import', () => {
  it('lists the part files the assembly needs and how many components it holds', async () => {
    const r = await readAssembly(await k(), syntheticAssembly());
    expect(r.ok && r.info).toMatchObject({ name: 'TOP', parts: ['Plate.SLDPRT', 'Bracket.SLDPRT'], hidden: 1 });
  });

  it('places every supplied part where the assembly has it, keeps hidden ones marked, and builds', async () => {
    const seen: string[] = [];
    const r = await importAssembly(await k(), syntheticAssembly(), [file('plate.sldprt'), file('Bracket.SLDPRT')], { joints: false, convert: (_b, n) => boxPart(n), onPart: (n) => seen.push(n) });
    if (!r.ok) throw new Error(r.message);
    expect(seen).toEqual(['Plate.SLDPRT', 'Bracket.SLDPRT']);
    expect(r.missing).toEqual([]);
    expect(r.failed).toEqual([]);
    const session = await Session.open(r.part);
    const report = await session.regenReport(), facts = await session.facts();
    await session.close();
    expect(report.errors).toEqual([]);
    expect(facts.volume).toBeCloseTo(3 * 1000, 0);
    const doc = r.part as unknown as { features: Array<{ id: string; name: string; type: string; hidden?: boolean; place: { o: number[] } }> };
    // the ids the tree and the body list work from
    for (const f of doc.features) expect(f.id).toMatch(/^F\d+$/);
    expect(doc.features.map((f) => f.type)).toEqual(['insertPart', 'insertPart', 'insertPart']);
    expect(doc.features.map((f) => !!f.hidden)).toEqual([false, true, false]);
    expect(doc.features.map((f) => Math.round(f.place.o[0]))).toEqual([0, 50, 100]);
  });

  it('says which part files are missing or could not be read, and imports the rest', async () => {
    const r = await importAssembly(await k(), syntheticAssembly(), [file('Plate.SLDPRT')], { joints: false, convert: async () => ({ ok: false, code: 'trap', message: 'unreadable' }) as never });
    if (!r.ok) throw new Error(r.message);
    expect(r.missing).toEqual(['Bracket.SLDPRT']);
    expect(r.failed).toEqual([{ file: 'Plate.SLDPRT', reason: 'unreadable' }]);
  });

  it('refuses a file that is not an assembly', async () => {
    const r = await readAssembly(await k(), new Uint8Array([1, 2, 3, 4]));
    expect(r.ok).toBe(false);
  });
});
