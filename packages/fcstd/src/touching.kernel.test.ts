// Stored solids that touch themselves, or are written in a way the kernel reads wrongly, open as the exact solid.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerKernel, type WorkerKernel } from '@ck/kernel-client/node';
import { brepEdges } from './brep';
import { turnedSpheres } from './roundSurfaces';
import { type FcKernel, isWhy, measurePart, StoredShapes } from './stored';
import { untouched } from './touching';

const DIR = `${process.cwd()}/packages/fcstd/corpus/shapes/`, text = (name: string) => readFileSync(`${DIR}${name}.brp`, 'latin1').replace(/\r\n?/g, '\n');
const count = (t: string, type: string) => t.split('\n').filter((l) => l === type).length;

describe('solids that touch themselves', () => {
  it('an edge with four faces is written twice, the edges and faces of the others stay', () => {
    const t = text('touch_edge'), u = untouched(t)!;
    expect(count(u, 'So')).toBe(1);
    expect(u.slice(0, u.indexOf('\nTShapes'))).toBe(t.slice(0, t.indexOf('\nTShapes'))); // no curve and no surface is touched
    expect(untouched(u)).toBeNull(); // nothing is left to do
  });
  it('a text that cannot be read is left alone', () => {
    expect(untouched('')).toBeNull(); expect(untouched(text('touch_edge').slice(0, 5000))).toBeNull();
  });
  it('a point where two corners meet is written twice, less than a tolerance apart', () => {
    const at = (t: string) => t.split('\n').filter((_, i, l) => l[i - 2] === 'Ve').map((l) => l.trim().split(/\s+/).map(Number)).filter((p) => Math.hypot(p[0] - 10, p[1] - 10, p[2] - 10) < 1e-3);
    expect(at(text('touch_point'))).toHaveLength(1);
    const two = at(untouched(text('touch_point'))!), d = Math.abs(two[0][0] - two[1][0]);
    expect(two.length).toBeGreaterThanOrEqual(2); expect(d).toBeGreaterThan(1e-7); expect(d).toBeLessThan(1e-6);
  });
});

describe('stored solids that need care', { skip: !process.env.CK_WASM }, () => {
  let wk: WorkerKernel, k: FcKernel;
  beforeAll(async () => { wk = await createWorkerKernel(process.env.CK_WASM!); k = wk as unknown as FcKernel; });
  afterAll(() => wk?.close());
  // two blocks on a plate that meet in one upright edge; a block on a post that touches another with one corner; a pipe bend whose circle leans by 3e-5
  for (const [name, volume] of [['touch_edge', 20 * 20 * 4 + 2 * 8 * 8 * 6], ['touch_point', 1600 + 8 * 8 * 6 + 6 * 6 * 4 + 6 * 6 * 6], ['pipe_bend', Math.PI * 25 * 40 * 2.6]] as Array<[string, number]>)
    it(name, async () => {
      const s = new StoredShapes(k, async () => text(name)), got = await s.load('a.brp'), part = { format: 'ck-part', version: 1, name: 'x', seq: 9, features: [] as unknown[] };
      if (isWhy(got)) throw new Error(got.why);
      expect(got.measure.volume).toBeCloseTo(volume, 3); expect(got.measure.solids).toBe(1);
      expect(got.edges.length).toBe(brepEdges(text(name)).length); // the numbers are those of the file, not of the text with an edge twice
      const f = await s.feature(part as never, 'a.brp', { id: 'F1', name: 'x' });
      if (isWhy(f)) throw new Error(f.why);
      part.features.push(f.feature);
      const again = await measurePart(k, part as never);
      expect(isWhy(again) ? again.why : again.volume).toBeCloseTo(volume, 3);
    });
});

it('the poles of a ball are put elsewhere, its centre and radius stay', () => {
  const step = `DATA;\n#1=CARTESIAN_POINT('',(1.,2.,3.));\n#2=DIRECTION('',(0.,0.,1.));\n#3=DIRECTION('',(1.,0.,0.));\n#4=AXIS2_PLACEMENT_3D('',#1,#2,#3);\n#5=SPHERICAL_SURFACE('',#4,5.);\n#6=PLANE('',#4);\nENDSEC;\n`;
  const all = turnedSpheres(step);
  expect(all).toHaveLength(3); expect(turnedSpheres(step.replace('SPHERICAL', 'X'))).toEqual([]);
  for (const t of all) { const p = /#5=SPHERICAL_SURFACE\('',#(\d+),5\.\)/.exec(t)![1]; expect(p).not.toBe('4'); expect(t).toMatch(new RegExp(`#${p}=AXIS2_PLACEMENT_3D\\('',#1,`)); expect(t).toContain("#6=PLANE('',#4);"); }
});
