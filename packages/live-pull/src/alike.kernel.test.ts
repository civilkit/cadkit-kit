import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alikeLoops, alikeTeeth, loopsOf } from './alike';
import { factsOf, travel } from './facts';
import { WasmKernel } from './host';
import { planFor, pullFace } from './plan';
import type { Doc, Feat, Plan, V2 } from './types';

/** A sketch from closed polygons. Sides are e1, e2, ... in order. */
function sketch(id: string, loops: V2[][], constraints: unknown[] = []): Feat {
  const points: unknown[] = [], entities: unknown[] = [];
  let p = 0, e = 0;
  for (const l of loops) { const at = p; l.forEach(([x, y]) => points.push({ id: `p${++p}`, x, y })); l.forEach((_, i) => entities.push({ type: 'line', id: `e${++e}`, p1: `p${at + i + 1}`, p2: `p${at + ((i + 1) % l.length) + 1}` })); }
  return { type: 'sketch', id, plane: { kind: 'std', id: 'front' }, points, entities, constraints };
}
const rect = (x: number, y: number, w: number, h: number): V2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const turn = (l: V2[], a: number, o: V2 = [0, 0]): V2[] => l.map(([x, y]) => [o[0] + (x - o[0]) * Math.cos(a) - (y - o[1]) * Math.sin(a), o[1] + (x - o[0]) * Math.sin(a) + (y - o[1]) * Math.cos(a)]);
const mirror = (l: V2[]): V2[] => l.map(([x, y]) => [-x, y]);
const L: V2[] = [[10, 0], [30, 0], [30, 6], [16, 6], [16, 15], [10, 15]];
const teeth = (n: number): V2[] => { const top: V2[] = []; for (let i = 0; i < n; i++) top.push([i * 10 + 2, 5], [i * 10 + 2, 12], [i * 10 + 7, 12], [i * 10 + 7, 5]); return [[-5, 0], [n * 10 + 5, 0], [n * 10 + 5, 5], ...top.reverse(), [-5, 5]]; };
const ids = (a: { sides: Array<{ id: string }> } | null): string[] => (a?.sides ?? []).map((s) => s.id);

describe('shapes that match', () => {
  it('a row keeps the same side', () => {
    const a = alikeLoops([sketch('S', [0, 1, 2].map((i) => rect(i * 10, 0, 4, 30)))], 'e2', [1, 0], false)!;
    expect(ids(a)).toEqual(['e2', 'e6', 'e10']);
    expect(a).toMatchObject({ count: 3, even: true, what: 'fins' });
    expect(a.sides.every((s) => Math.abs(s.n[0] - 1) < 1e-9)).toBe(true);
  });
  it('unevenly spaced: still a match, but not a row', () => expect(alikeLoops([sketch('S', [0, 10, 25].map((x) => rect(x, 0, 4, 30)))], 'e2', [1, 0], false)).toMatchObject({ count: 3, even: false }));
  it('a ring turns the side along, off the axis too', () => {
    const o: V2 = [50, 20], a = alikeLoops([sketch('S', [0, 1, 2, 3, 4].map((i) => turn(rect(70, 18, 12, 4), (i * 2 * Math.PI) / 5, o)))], 'e2', [1, 0], true)!;
    expect(ids(a)).toEqual(['e2', 'e6', 'e10', 'e14', 'e18']);
    expect(a.even).toBe(true);
    a.sides.forEach((s, i) => { expect(s.n[0]).toBeCloseTo(Math.cos((i * 2 * Math.PI) / 5), 6); expect(s.n[1]).toBeCloseTo(Math.sin((i * 2 * Math.PI) / 5), 6); });
  });
  it('four slots in a cross go outward, not all the same way', () => {
    const a = alikeLoops([sketch('S', [0, 1, 2, 3].map((i) => turn(rect(10, -2, 12, 4), (i * Math.PI) / 2)))], 'e2', [1, 0], true)!;
    expect(a.sides.map((s) => s.n.map(Math.round).map((v) => v + 0))).toEqual([[1, 0], [0, 1], [-1, 0], [0, -1]]);
  });
  it('a grid of pads keeps the same side', () => expect(alikeLoops([sketch('S', [[0, 0], [10, 0], [0, 10], [10, 10]].map(([x, y]) => rect(x, y, 4, 4)))], 'e2', [1, 0], false)!.sides.every((s) => s.n[0] > 0.99)).toBe(true));
  it('in a mirror the side is the one of the shape, not the one that faces the same way', () => {
    const a = alikeLoops([sketch('S', [L, mirror(L)])], 'e2', [1, 0], false)!;                  // the short end of an L
    expect(ids(a)).toEqual(['e2', 'e8']);
    expect(a.sides[1].n[0]).toBeCloseTo(-1, 9);
    expect(a.even).toBe(false);
  });
  it('pockets open to the outside: the walls that exist match', () => {
    const a = alikeLoops([sketch('S', [rect(-22, 1, 7, 26), rect(15, 1, 7, 26), rect(-22, -27, 7, 26), rect(15, -27, 7, 26)])], 'e2', [1, 0], true, (_, id) => ['e2', 'e8', 'e10', 'e16'].includes(id))!;
    expect(ids(a)).toEqual(['e2', 'e8', 'e10', 'e16']);
    expect(a.sides.map((s) => Math.round(s.n[0]))).toEqual([1, -1, 1, -1]);
  });
  it('nearly equal is not equal', () => {
    expect(alikeLoops([sketch('S', [rect(0, 0, 4, 30), rect(10, 0, 4.01, 30), rect(20, 0, 4, 30.02)])], 'e2', [1, 0], false)).toBeNull();
    expect(ids(alikeLoops([sketch('S', [rect(0, 0, 4, 30), rect(10, 0, 4, 30), rect(20, 0, 4, 31)])], 'e2', [1, 0], false))).toEqual(['e2', 'e6']);
  });
  it('a hole does not match an island', () => expect(alikeLoops([sketch('S', [rect(0, 0, 50, 50), rect(10, 10, 5, 8), rect(70, 10, 5, 8)])], 'e5', [0, -1], false)).toBeNull());
  it('teeth of a rack', () => {
    const sk = sketch('S', [teeth(5)]), top = sk.entities.find((e: any) => { const p = sk.points.filter((q: any) => q.id === e.p1 || q.id === e.p2); return p.every((q: any) => q.y === 12); }).id;
    expect(alikeTeeth(sk, top, [0, 1])).toMatchObject({ count: 5, even: true });
    expect(alikeTeeth(sk, 'e1', [0, -1])).toBeNull();
  });
  it('the sides of a hexagon are not shapes', () => expect(alikeTeeth(sketch('S', [Array.from({ length: 6 }, (_, i): V2 => [Math.cos((i * Math.PI) / 3) * 9, Math.sin((i * Math.PI) / 3) * 9])]), 'e1', [0, 1])).toBeNull());
  it('open chains are no outlines', () => expect(loopsOf({ id: 'S', type: 'sketch', points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 0 }], entities: [{ id: 'e', type: 'line', p1: 'a', p2: 'b' }] })).toEqual([]));
});

describe('pulling one of several shapes', { skip: !process.env.CK_WASM }, () => {
  const mod = process.env.CK_WASM ? new WebAssembly.Module(readFileSync(process.env.CK_WASM)) : null!;
  const k = mod && new WasmKernel(mod), request = (m: Record<string, unknown>) => k.call(m);
  const facts = (part: Doc) => factsOf(k.call({ type: 'regen', tag: 'pull', part }).result);
  const part = (features: Feat[]): Doc => ({ format: 'ck-part', version: 1, features });
  const pull = (features: Feat[], over: Partial<Feat> = {}): Doc => part([...features, { type: 'extrude', id: 'X', op: 'add', sketch: 'S', end: 'blind', depth: 10, ...over }]);
  const plans = async (doc: Doc, face: string): Promise<Plan[]> => (await pullFace(doc, face, { request, reply: k.call({ type: 'regen', tag: 'pull', part: doc }).result })).plans;
  /** Every side goes `d` along its own normal. */
  const all = (doc: Doc, p: Plan, faces: string[], d: number): void => {
    const a = facts(doc), b = facts(p.docAt(d));
    expect(b.errors).toEqual([]);
    for (const f of faces) expect(travel(a.byId.get(f)!, b, d)).toBeCloseTo(d, 6);
    expect(p.docAt(d).features.length).toBe(doc.features.length);
  };

  it('a row: all alike first, this one next to it', async () => {
    const doc = pull([sketch('S', [0, 1, 2].map((i) => rect(i * 10, 0, 4, 30)))]), l = await plans(doc, 'X.S.e6');
    expect(l[0]).toMatchObject({ scope: 'matching', count: 3, what: 'fins', label: 'All 3 fins alike', pair: l[1].id });
    expect(l[1]).toMatchObject({ scope: 'one', pair: l[0].id });
    expect(l[0].sideEffects[0]).toBe('2 matching shapes move too');
    expect(l[0].docAt(0)).toBe(doc);
    expect(l[0].opsAt(2).length).toBe(1);
    all(doc, l[0], ['X.S.e2', 'X.S.e6', 'X.S.e10'], 2);
    expect(l[0].range[1]).toBeLessThan(6);                       // they would touch
    expect(l[0].range[1]).toBeGreaterThan(5.9);
    expect(planFor(l, 8)).toBe(l[0]);                            // and it does not turn into a pull of one
    expect((await plans(l[0].docAt(2), 'X.S.e6')).slice(0, 2).map((p) => p.id)).toEqual(l.slice(0, 2).map((p) => p.id));
  });
  it('two shapes: this one first', async () => {
    const l = await plans(pull([sketch('S', [rect(0, 0, 4, 30), rect(10, 0, 4, 30)])]), 'X.S.e2');
    expect(l.slice(0, 2).map((p) => p.scope)).toEqual(['one', 'matching']);
  });
  it('a ring', async () => {
    const doc = pull([sketch('S', [0, 1, 2, 3, 4].map((i) => turn(rect(70, 18, 12, 4), (i * 2 * Math.PI) / 5, [50, 20])))]), l = await plans(doc, 'X.S.e6');
    expect(l[0].scope).toBe('matching');
    all(doc, l[0], ['X.S.e2', 'X.S.e6', 'X.S.e10', 'X.S.e14', 'X.S.e18'], 1.5);
  });
  it('mirrored', async () => {
    const doc = pull([sketch('S', [L, mirror(L)])]), p = (await plans(doc, 'X.S.e2')).find((x) => x.scope === 'matching')!;
    all(doc, p, ['X.S.e2', 'X.S.e8'], 1);
  });
  it('teeth of a rack', async () => {
    const sk = sketch('S', [teeth(4)]), doc = pull([sk]), f = facts(doc).faces.filter((x) => x.n && x.n[1] > 0.99 && Math.abs(x.off! - 12) < 1e-9).map((x) => x.id), l = await plans(doc, f[1]);
    expect(l[0]).toMatchObject({ scope: 'matching', count: 4, what: 'teeth' });
    all(doc, l[0], f, 2);
  });
  it('shapes held by dimensions change their dimensions', async () => {
    const w = (i: number) => [{ id: `h${i}`, type: 'horizontal', refs: [`e${4 * i + 1}`] }, { id: `t${i}`, type: 'horizontal', refs: [`e${4 * i + 3}`] }, { id: `v${i}`, type: 'vertical', refs: [`e${4 * i + 2}`] }, { id: `l${i}`, type: 'vertical', refs: [`e${4 * i + 4}`] },
      { id: `w${i}`, type: 'hdist', refs: [`p${4 * i + 1}`, `p${4 * i + 2}`], value: 4 }, { id: `g${i}`, type: 'vdist', refs: [`p${4 * i + 2}`, `p${4 * i + 3}`], value: 30 }];
    const doc = pull([sketch('S', [0, 1, 2].map((i) => rect(i * 10, 0, 4, 30)), [0, 1, 2].flatMap(w))]), l = await plans(doc, 'X.S.e2');
    expect(l[0].scope).toBe('matching');
    all(doc, l[0], ['X.S.e2', 'X.S.e6', 'X.S.e10'], 1);
    expect(l[0].range[1]).toBeLessThan(6);
    expect(l[0].range[1]).toBeGreaterThan(5.9);
    expect(l[0].range[0]).toBeGreaterThanOrEqual(-4);
    expect(l[0].docAt(1).features[0].constraints.filter((c: any) => c.type === 'hdist').map((c: any) => c.value)).toEqual([5, 5, 5]);
  });
  it('features of their own, made the same way', async () => {
    const one = (i: number, h = 10): Feat[] => [{ ...sketch('S' + i, [rect(i * 10, 0, 4, 30)]) }, { type: 'extrude', id: 'X' + i, op: 'add', sketch: 'S' + i, end: 'blind', depth: h }];
    const doc = part([...one(0), ...one(1), ...one(2), ...one(3, 12)]), l = await plans(doc, 'X1.S.e2');
    expect(l[0]).toMatchObject({ scope: 'matching', count: 3 });     // the fourth is higher
    all(doc, l[0], ['X0.S.e2', 'X1.S.e2', 'X2.S.e2'], 1);
  });

  it('one whose walls were cut away later is not counted', async () => {
    const doc = part([sketch('S', [0, 1, 2, 3].map((i) => rect(i * 10, 0, 4, 30))), { type: 'extrude', id: 'X', op: 'add', sketch: 'S', end: 'blind', depth: 10 },
      sketch('T', [rect(32, -5, 20, 40), rect(28, -5, 3, 40)]), { type: 'extrude', id: 'Y', op: 'cut', sketch: 'T', end: 'throughBoth', depth: 10 }]), p = (await plans(doc, 'X.S.e2')).find((x) => x.scope === 'matching')!;
    expect(facts(doc).byId.has('X.S.e14')).toBe(false);
    expect([p.count, p.label]).toEqual([3, expect.stringMatching(/^All 3 /)]);
    all(doc, p, ['X.S.e2', 'X.S.e6', 'X.S.e10'], 1);
  });

  const base: Feat[] = [sketch('B', [rect(-40, -40, 80, 80)]), { type: 'extrude', id: 'P', op: 'add', sketch: 'B', end: 'blind', depth: 5 }];
  it('a ring made by a pattern, off the axis: any copy turns the pull back to the first', async () => {
    const seed = sketch('S', [rect(20, 8, 10, 4)]), axis = { kind: 'axis', point: [5, 0, 10], dir: [0, 1, 0] };
    const doc = part([...base, seed, { type: 'extrude', id: 'X', op: 'add', sketch: 'S', end: 'blind', depth: 12 }, { type: 'cpattern', id: 'C', seeds: ['X'], axis, count: 5, angle: 360, equal: true }]);
    const f = facts(doc);
    expect(f.errors).toEqual([]);
    const copies = f.faces.filter((x) => /^X\.S\.e2(~\d+)?(@|$)/.test(x.id)).map((x) => x.id);
    expect(copies.length).toBe(5);
    for (const c of copies) all(doc, (await plans(doc, c))[0], copies, 2);
  });
  it('mirrored features follow', async () => {
    const doc = part([...base, sketch('S', [L]), { type: 'extrude', id: 'X', op: 'add', sketch: 'S', end: 'blind', depth: 12 }, { type: 'mirror', id: 'M', seeds: ['X'], plane: { kind: 'std', id: 'right' } }]);
    const f = facts(doc);
    expect(f.errors).toEqual([]);
    const both = f.faces.filter((x) => /^X\.S\.e2(~\d+)?(@|$)/.test(x.id)).map((x) => x.id);
    expect(both.length).toBe(2);
    for (const c of both) all(doc, (await plans(doc, c))[0], both, 2);
  });
});
