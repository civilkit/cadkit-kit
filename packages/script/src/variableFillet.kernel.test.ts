// fillet(edges, { variable, law, points }) reaches the kernel as a variable fillet with its law and radius points.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory } from '../../../apps/cad/src/controller';
import { runScript, type ScriptHost } from './index';

const opened: Session[] = [];
afterEach(async () => { await Promise.all(opened.splice(0).map((s) => s.close().catch(() => {}))); });

async function rig() {
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); opened.push(s); return s; } };
  const controller = new Controller({ store: createStore(), view: { setBody() {}, setHighlight() {}, setSketchEdit() {} }, kernel });
  await controller.load(emptyPart('start'));
  const host: ScriptHost = {
    load: (d) => controller.load({ ...emptyPart('x'), ...d } as unknown as PartDoc),
    edit: async (ops, why) => (await controller.edit(ops, why)) as never,
    geometry: () => ({ mesh: controller.bodyFaces(), edges: controller.bodyEdges(), box: controller.bodyBox() }),
  };
  const volume = async () => ((await (opened.at(-1) as Session).massProps()) as { volume: number }).volume;
  return { host, volume };
}
const BOX = "const p = part('B').sketch('front', (s) => s.rect(40, 20)).extrude(20);\n";
const TOP_FRONT = "edges({ parallel: 'X', onFace: face('>Z'), near: [0, -10, 20], within: 1 })";

describe('script: variable fillet law and radius points', { skip: !process.env.CK_WASM }, () => {
  /** The volume after the script, read at once: `rig().volume` follows the session opened last. */
  const run = async (opts: string) => {
    const r = await rig();
    const res = await runScript(`${BOX}p.fillet(${TOP_FRONT}, ${opts});`, r.host);
    expect(res.errors).toEqual([]);
    return r.volume();
  };
  it('writes the smooth law and the inner radius points', async () => {
    const lin = await run('{ variable: [1, 6] }');
    expect(16000 - lin).toBeCloseTo((1 - Math.PI / 4) * 40 * (1 + 6 + 36) / 3, 3);
    expect(await run("{ variable: [1, 6], law: 'smooth' }")).toBeLessThan(lin);   // the smooth law rounds a little more away
    expect(await run('{ variable: [1, 2], points: [[0.5, 4]] }')).toBeLessThan(await run('{ variable: [1, 2] }'));   // a 4 mm point in the middle removes more
  }, 240000);
});
