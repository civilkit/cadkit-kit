import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../../../apps/cad/src/controller';
import { runScript, type ScriptHost } from './index';
import { historyScript } from './exportHistory';

// The history of a document as a script (exportHistory.ts): running it again gives the same feature ids and the same volume.
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

interface Out { vol: number; ok: boolean; bbox: { min: number[]; max: number[]; size: number[] }; errors: string[]; features: Array<Record<string, unknown>> }
async function build(body: string, readBack = true): Promise<Out> {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await controller.load(emptyPart('x') as never);
  const h: ScriptHost = {
    load: (d) => controller.load({ ...emptyPart('x'), ...d } as unknown as PartDoc),
    edit: (ops, why) => controller.edit(ops, why) as never,
    geometry: () => ({ mesh: controller.bodyFaces(), edges: controller.bodyEdges(), box: controller.bodyBox() }),
    build: (d, v) => controller.scratchBuild(d as never, v) as never, release: () => controller.scratchRelease(), facts: (n) => controller.scratchFacts(n),
  };
  const code = body + (readBack ? `
const vol = await p.volume(); const ok = await p.isValid(); const bb = await p.bbox();
throw new Error('KN' + JSON.stringify({ vol, ok, bbox: bb }));
` : `
throw new Error('KN' + JSON.stringify({ vol: 0, ok: true, bbox: { min: [], max: [], size: [] } }));
`);
  const r = await runScript(code, h);
  const e = r.errors.find((x) => x.message.startsWith('KN'));
  if (!e) throw new Error('script failed: ' + r.errors.map((x) => x.message).join(' | '));
  return { ...(JSON.parse(e.message.slice(2)) as Out), features: controller.document()!.features as unknown as Array<Record<string, unknown>>, errors: r.errors.filter((x) => !x.message.startsWith('KN')).map((x) => x.message) };
}

describe('history as a script', () => {
  it('a block with a hole through a face and a fillet comes back with the same ids and the same volume', async () => {
    const first = await build(`const p = part('Block').sketch('front', (s) => s.rect(40, 30)).extrude(20).hole(face('>Z'), [0, 0], { diameter: 8 }).fillet(edges('|Z'), 3);`);
    expect(first.errors).toEqual([]);
    const { text, skipped } = historyScript({ name: 'Block', features: first.features });
    expect(skipped).toEqual([]);
    const again = await build(text.replace(/\npart\(/, '\nconst p = part('));
    expect(again.errors).toEqual([]);
    expect(again.features.map((f) => `${f.id}:${f.type}`)).toEqual(first.features.map((f) => `${f.id}:${f.type}`));
    expect(again.ok).toBe(true);
    expect(Math.abs(again.vol - first.vol)).toBeLessThan(first.vol * 1e-6);
  }, 120000);

  it('a sketch keeps its constraints, driven dimensions, label places and every extra field through Export history', async () => {
    const sketch = {
      type: 'sketch', id: 'F1', name: 'Plate', plane: { kind: 'std', id: 'front' },
      points: [{ id: 'A', x: 0, y: 0, fixed: true }, { id: 'B', x: 40, y: 0 }, { id: 'C', x: 40, y: 30 }, { id: 'D', x: 0, y: 30 }],
      entities: [{ id: 'l1', type: 'line', p1: 'A', p2: 'B' }, { id: 'l2', type: 'line', p1: 'B', p2: 'C' }, { id: 'l3', type: 'line', p1: 'C', p2: 'D' }, { id: 'l4', type: 'line', p1: 'D', p2: 'A' }],
      constraints: [
        { id: 'k1', type: 'horizontal', refs: ['l1'] }, { id: 'k2', type: 'vertical', refs: ['l2'] }, { id: 'k3', type: 'horizontal', refs: ['l3'] }, { id: 'k4', type: 'vertical', refs: ['l4'] },
        { id: 'd1', type: 'distance', refs: ['A', 'B'], value: 40, expr: 'w' }, { id: 'd2', type: 'distance', refs: ['B', 'C'], value: 30 },
        { id: 'r1', type: 'distance', refs: ['A', 'C'], value: 50, driven: true }, { id: 's1', type: 'equal', refs: ['l1', 'l3'], suppressed: true },
      ],
      refDims: [{ id: 'rd1', type: 'distance', refs: ['A', 'C'] }],
      dimPlacement: { d1: { level: 2, side: -1 } },
    };
    const doc = { name: 'Plate', variables: [{ name: 'w', expr: '40' }], features: [sketch, { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 5 }] };
    const { text, skipped } = historyScript(doc as never);
    expect(skipped).toEqual([]);
    const again = await build(text.replace(/\npart\(/, '\nconst p = part('));
    expect(again.errors).toEqual([]);
    expect(again.features[0]).toEqual(sketch);
  }, 120000);
});
