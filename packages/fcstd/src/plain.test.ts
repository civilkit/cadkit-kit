import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { plainOf } from './plain';
import { zipEntries, zipFile } from './zip';

const GEN = process.cwd() + '/packages/fcstd/corpus/generated/';
const shape = async (model: string, object: string) => { const b = new Uint8Array(readFileSync(`${GEN}${model}.FCStd`)); expect(zipEntries(b).some((e) => e.name === `${object}.Shape.brp`)).toBe(true); return new TextDecoder().decode((await zipFile(b, `${object}.Shape.brp`))!); };
const say = (p: ReturnType<typeof plainOf>) => p?.map((x) => (x.kind === 'prism' ? `prism ${x.edges.length} edges, ${x.height.toFixed(3)} along ${x.dir.map((v) => Math.round(v) + 0)}` : `turned ${x.edges.length} edges about ${x.axis.map((v) => Math.abs(Math.round(v)))}`)) ?? null;

describe('what a stored solid is', { skip: !existsSync(GEN) }, () => {
  it('an extruded outline, standing the way the object stands', async () => {
    expect(say(plainOf(await shape('10_sketch_rect_pad', 'Pad'), [0, 0, 1]))).toEqual(['prism 4 edges, 10.000 along 0,0,1']);
    expect(say(plainOf(await shape('10_sketch_rect_pad', 'Pad'), [1, 0, 0]))).toEqual(['prism 4 edges, 20.000 along 1,0,0']);
    expect(say(plainOf(await shape('12_sketch_slot_arcs', 'Pad'), [0, 0, 1]))![0]).toMatch(/^prism 4 edges/);
  });
  it('a section turned about an axis', async () => {
    expect(say(plainOf(await shape('60_part_primitives', 'Cone'), [0, 0, 1]))).toEqual(['turned 4 edges about 0,0,1']);
    expect(say(plainOf(await shape('60_part_primitives', 'Sphere'), [0, 0, 1]))).toEqual(null); // no ring: a sphere is read as one elsewhere
  });
  it('anything else is not guessed', async () => {
    expect(plainOf(await shape('66_part_loft', 'LoftThreeSmooth'), [0, 0, 1])).toBeNull();
    expect(plainOf('no shape', [0, 0, 1])).toBeNull();
  });
});
