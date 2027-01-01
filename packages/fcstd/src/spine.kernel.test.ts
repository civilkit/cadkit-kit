// Sweeps along a part of an outline, with several sections that are one, along a line that is not square to the section, along a spline.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import type { Feat } from './ctx';
import { zip } from './fixture';
import { importFcstd } from './import';
import { closure } from './plan';
import { openFcstd } from './result';
import type { FcKernel } from './stored';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
/** in `xml`, the property `prop` of object `o` */
const set = (xml: string, o: string, prop: string, value: string) => {
  const at = xml.indexOf(`<Object name="${o}"`, xml.indexOf('<ObjectData')), p = xml.indexOf(`<Property name="${prop}"`, at), a = xml.indexOf('>', p) + 1, b = xml.indexOf('</Property>', a);
  expect(at > 0 && p > at && b > a).toBe(true);
  return xml.slice(0, a) + value + xml.slice(b);
};

describe('sweeps', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  const changed = async (model: string, edit: (xml: string) => string) => {
    const bytes = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)), files: Record<string, string> = {};
    for (const e of zipEntries(bytes)) files[e.name] = new TextDecoder().decode((await zipFile(bytes, e.name))!);
    return zip({ ...files, 'Document.xml': edit(files['Document.xml']) }, true);
  };
  /** the features of one step, and the volume they make */
  const step = async (bytes: Uint8Array, fc: string) => {
    const imp = await importFcstd(bytes), s = imp.steps.find((x) => x.fc === fc)!, feats = closure(imp.part.features, s.features).map((f) => { const { body: _, target: __, ...q } = f as Feat; return q.op === 'newBody' ? { ...q, op: 'add' } : q; });
    const r = await k.request({ type: 'regen', tag: 'q', part: { ...imp.part, bodyRules: undefined, features: feats } } as never);
    expect((r.result as { errors: unknown[] }).errors).toEqual([]);
    return { feats, volume: ((await k.request({ type: 'massProps', tag: 'q' } as never)).result as { volume: number }).volume };
  };

  it('two sections that are the same outline: the sweep of one', async () => {
    const r = await openFcstd(k, await changed('67_part_sweep', (x) => set(x, 'SweepArc', 'Sections', '<LinkList count="2"><Link value="Profile"/><Link value="Profile"/></LinkList>')));
    expect(r.kind).toBe('full');
    expect(r.warnings.filter((w) => w.code === 'sameSections').map((w) => w.object)).toEqual(['SweepArc']);
  }, 60000);

  it('a section that leans to a straight path is moved along it as it is', async () => {
    const a = Math.PI / 12, s = await step(await changed('67_part_sweep', (x) => set(x, 'Profile', 'Placement', `<PropertyPlacement Px="0" Py="0" Pz="0" Q0="0" Q1="${Math.sin(a)}" Q2="0" Q3="${Math.cos(a)}"/>`)), 'SweepLine');
    expect(s.feats.filter((f) => f.type !== 'plane').map((f) => f.type)).toEqual(['sketch', 'sketch', 'loft']);
    expect(s.volume).toBeCloseTo(Math.PI * 9 * Math.cos(2 * a) * 30, 3);
  }, 60000);

  it('along one edge of an outline', async () => {
    const s = await step(await changed('53_pipe', (x) => set(set(x, 'ProfileLine', 'Placement', '<PropertyPlacement Px="0" Py="0" Pz="0" Q0="0.5" Q1="0.5" Q2="0.5" Q3="0.5"/>'), 'PipeLine', 'Spine', '<LinkSub value="BaseSketch" count="1"><Sub value="Edge1"/></LinkSub>')), 'PipeLine');
    const path = s.feats.find((f) => f.id === (s.feats.at(-1)!.path as { id: string }).id) as unknown as { points: Array<{ id: string; x: number; y: number }>; entities: Array<{ type: string; construction?: boolean; p1: string; p2: string }> };
    const left = path.entities.filter((e) => !e.construction), r = (s.feats.find((f) => f.id === s.feats.at(-1)!.sketch) as unknown as { entities: Array<{ r: number }> }).entities[0].r;
    expect([left.length, path.entities.filter((e) => e.type === 'line').length >= 4]).toEqual([1, true]);
    const [a, b] = [left[0].p1, left[0].p2].map((id) => path.points.find((p) => p.id === id)!);
    expect(s.volume).toBeCloseTo(Math.PI * r * r * Math.hypot(a.x - b.x, a.y - b.y), 4);
  }, 60000);
});
