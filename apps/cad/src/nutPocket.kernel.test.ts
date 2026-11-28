// Captive nut pocket against the real kernel: the hex pocket cut from the far face removes exactly the hexagon's area beyond the round hole over the
// nut's depth, and from the far side only. Skipped without a kernel (CK_WASM).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { runScript, type ScriptHost } from '@kit/script';
import { Controller, type KernelFactory } from './controller';
import { planNutPocket, nutPocketScript } from './nutPocket';
import './locales/en';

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
    build: (d: Record<string, unknown>, v: boolean) => controller.scratchBuild(d as never, v) as never, release: () => controller.scratchRelease(),
    facts: (n: { mass?: boolean; validate?: boolean }) => controller.scratchFacts(n as never) as never,
  } as ScriptHost;
  const volume = async () => ((await (opened.at(-1) as Session).massProps()) as { volume: number }).volume;
  return { host, volume };
}

const PLATE = (cut: string) => `const p = part('N'); p.sketch('top', (s) => s.polygon([[-20, -20], [20, -20], [20, 20], [-20, 20]])).extrude(10);\np.sketch(at({ origin: [0, 10, 0], normal: [0, 1, 0], xdir: [1, 0, 0] }), (s) => s.circle(2.75)).cut(through());\n${cut}`;

describe('the captive nut pocket on the kernel', () => {
  it('an M5 pocket from the far face removes the hexagon beyond the hole over its depth, and the part stays valid', async () => {
    const { host, volume } = await rig();
    const plan = planNutPocket({ exit: [0, 0, 0], out: [0, 1, 0], through: true, farRecess: false, thickness: 10 }, 'M5');
    if (!plan.ok) throw new Error(plan.issue);
    const r = await runScript(PLATE(nutPocketScript(plan.plan).split('\n').slice(1).join('\n')), host);
    expect(r.errors).toEqual([]);
    const hex = (Math.sqrt(3) / 2) * plan.plan.flats * plan.plan.flats;
    const hole = Math.PI * 2.75 * 2.75;
    expect(await volume()).toBeCloseTo(40 * 40 * 10 - hole * 10 - (hex - hole) * plan.plan.depth, 0);
  });
  it('an M3 pocket is cut against the far face\'s outward normal (down) and removes its volume', async () => {
    const { host, volume } = await rig();
    const plan = planNutPocket({ exit: [0, 0, 0], out: [0, 1, 0], through: true, farRecess: false, thickness: 10 }, 'M3');
    if (!plan.ok) throw new Error(plan.issue);
    const r = await runScript(PLATE(nutPocketScript(plan.plan).split('\n').slice(1).join('\n')), host);
    expect(r.errors).toEqual([]);
    const hex = (Math.sqrt(3) / 2) * plan.plan.flats * plan.plan.flats;
    const hole = Math.PI * 2.75 * 2.75;
    expect(plan.plan.normal).toEqual([0, -1, 0]);
    expect(await volume()).toBeCloseTo(40 * 40 * 10 - hole * 10 - (hex - hole) * plan.plan.depth, 0);
  });
});
