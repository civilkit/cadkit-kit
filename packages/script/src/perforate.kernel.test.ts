// part.perforate through the script layer (the MCP run_script tool uses the same layer): a plate with a grid of round holes is ONE cellGrid feature.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../../../apps/cad/src/controller';
import { runScript, type ScriptHost } from './index';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
async function host() {
  const store = createStore();
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store, view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  const h: ScriptHost = {
    load: (d) => controller.load({ ...emptyPart('x'), ...d } as unknown as PartDoc),
    edit: (ops, why) => controller.edit(ops, why) as never,
    geometry: () => ({ mesh: controller.bodyFaces(), edges: controller.bodyEdges(), box: controller.bodyBox() }),
  };
  return { h, controller, vol: async () => ((await sessions.at(-1)!.massProps()) as { volume: number }).volume };
}

describe('part.perforate', { skip: !process.env.CK_WASM }, () => {
  it('a plate with 4 x 8 round holes: one cellGrid feature, the volume drops by 32 holes', async () => {
    const g = await host();
    const r = await runScript(`part('Vented plate').sketch('front', (s) => s.rect(80, 50)).extrude(3).perforate(face('>Z'), { shape: 'circle', size: 4, web: 4, rows: 4, columns: 8, margin: 4 });`, g.h);
    expect(r.errors).toEqual([]);
    const m = g.controller.markerOf(g.controller.document()!.features.at(-1)!.id);
    expect(m?.cells).toBe(32);
    expect(await g.vol()).toBeCloseTo(80 * 50 * 3 - 32 * Math.PI * 4 * 3, 0);
    expect(g.controller.document()!.features.filter((f) => (f as { type: string }).type === 'cellGrid')).toHaveLength(1);
  }, 120000);
  it('a blind depth and a square pattern are passed on', async () => {
    const g = await host();
    const r = await runScript(`part('P').sketch('front', (s) => s.rect(60, 40)).extrude(10).perforate(face('>Z'), { shape: 'rect', size: [5, 5], web: 3, pattern: 'square', rows: 3, columns: 4, margin: 4, depth: 4 });`, g.h);
    expect(r.errors).toEqual([]);
    const f = g.controller.document()!.features.at(-1) as unknown as Record<string, unknown>;
    expect(f.type).toBe('cellGrid');
    expect(f.stagger).toBe(false);
    expect(f.depth).toBe(4);
    expect(await g.vol()).toBeCloseTo(60 * 40 * 10 - 12 * 25 * 4, 0);
  }, 120000);
});
