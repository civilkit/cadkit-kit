import { describe, expect, it } from 'vitest';
import { blindStep } from './blind';
import { isTooLong, measurePart, OUT_OF_TIME, startClock, stopClock, timeUp, TOO_LONG, undrawn, workOf } from './stored';

const ok = (result: unknown) => ({ ok: true, result });
/** A closed tetrahedron whose first face is made larger by `gap`. */
const skin = (gap: number, failed: string[] = []) => {
  const [o, x, y, z] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], p = [[o, y, x], [o, x, z], [o, z, y], [x, y, z]].flat(2);
  p[4] += gap;
  return ok({ triangles: 4, failed, positions: { data: new Float32Array(p) }, triBody: { data: new Uint32Array(4) } });
};
/** A kernel that rebuilds everything and does not draw a face from feature `from` on. */
const kernel = (from: string, asked: string[] = []) => {
  let ids: string[] = [];
  return { request: async (m: any) => {
    if (m.type === 'regen') { ids = m.part.features.map((f: any) => f.id); return ok({ errors: [] }); }
    if (m.type === 'exportMesh') { asked.push(ids.join()); return skin(0, ids.includes(from) ? [`${from}.S.e1`] : []); }
    return ok({ volume: 1, area: 1, bodies: [{ volume: 1, area: 1 }] });
  } } as any;
};
const step = (fc: string, features: string[], x: object = {}) => ({ fc, type: 'x', body: 'B', shape: `${fc}.brp`, features, ...x });
const doc = (...steps: object[]) => ({ steps, part: { features: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].map((id) => ({ id, type: 'extrude' })) } }) as any;

it('finds the step a face that is not drawn comes with', async () => {
  const steps = [step('Pad', ['F1', 'F2']), step('Pocket', ['F3', 'F4']), step('Hole', ['F5', 'F6'])];
  for (const [from, fc] of [['F2', 'Pad'], ['F3', 'Pocket'], ['F6', 'Hole']]) expect((await blindStep(kernel(from), doc(...steps)))?.fc).toBe(fc);
});
it('takes the next step of the body for one without a shape, and none that is held already', async () => {
  const tool = step('Tool', ['F3'], { shape: undefined });
  expect((await blindStep(kernel('F3'), doc(step('Pad', ['F1', 'F2']), tool, step('Other', ['F4'], { body: 'C' }), step('Boolean', ['F5', 'F6']))))?.fc).toBe('Boolean');
  expect(await blindStep(kernel('F3'), doc(step('Pad', ['F1', 'F2']), step('Pocket', ['F3', 'F4'], { held: 'x' })))).toBeNull();
});
it('tells a coarse picture from one with a hole by the fine mesh', async () => {
  const asked: string[] = [], run = (gaps: Record<string, number>) => undrawn({ request: async (m: any) => { asked.push(m.quality); return skin(gaps[m.quality]); } } as any);
  expect(await run({ coarse: 0.009, normal: 0.002, fine: 0.0002 })).toBe(0);
  expect(await run({ coarse: 0.009, normal: 0.009, fine: 0.009 })).toBe(1);
  asked.length = 0;
  expect(await run({ coarse: 0.5, normal: 0.5, fine: 0 })).toBe(1);
  expect(asked).toEqual(['coarse', 'normal']);
});
describe('the time of the whole file', () => {
  const part = { features: [{ id: 'F1', type: 'importStep' }, { id: 'F2', type: 'cpattern' }] } as any;
  const slow = (id: string) => {
    const asked: unknown[] = [];
    return { asked, request: async (m: any) => { if (m.type !== 'regen') return ok({ volume: 1, area: 1, bodies: [{}] }); asked.push(m.opts.featureTimeMs === undefined ? 'free' : 'timed'); return ok({ errors: m.opts.featureTimeMs ? [[id, { code: 'featureBudgetExceeded' }]] : [] }); } } as any;
  };
  it('limits no step as long as no clock is set', async () => {
    const k = slow('F2');
    expect(['why' in (await measurePart(k, part)), k.asked]).toEqual([false, ['free']]);
  });
  it('gives a step a share of what is left, but a stored solid as long as it takes to be read', async () => {
    const a = slow('F1'), b = slow('F2');
    startClock(a, 60000); startClock(b, 60000);
    expect(['why' in (await measurePart(a, part)), a.asked]).toEqual([false, ['timed', 'free']]);
    expect([await measurePart(b, part), b.asked]).toEqual([{ why: TOO_LONG }, ['timed']]);
    expect([isTooLong(TOO_LONG), isTooLong('F2: the blend did not finish within 40 s'), isTooLong('the volume differs by 2 %')]).toEqual([true, true, false]);
  });
  it('rebuilds nothing more when it has run out, except solids of the file, and says so', async () => {
    const k = slow('F2');
    startClock(k, 0);
    expect([timeUp(k), await measurePart(k, part), k.asked]).toEqual([true, { why: OUT_OF_TIME }, []]);
    expect('why' in (await measurePart(k, { features: [part.features[0]] } as any))).toBe(false);
    stopClock(k);
    expect(timeUp(k)).toBe(false);
  });
  it('counts the features that are rebuilt, whatever time they take', async () => {
    const k = slow('F2');
    await measurePart(k, part); await measurePart(k, part);
    expect(workOf(k)).toBe(4);
  });
});
