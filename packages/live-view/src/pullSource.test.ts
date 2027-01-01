// No picture is ever asked for in one step, nor of a frame whose first answer names a broken shape. With a fake kernel, through all a pull can go through.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawable } from '../../live-pull/src/live';
import { PullShelf } from './shelf';
import { PullSource } from './pullSource';
import { twoStep } from './twoStep.testing';
import type { PullPlan } from './types';

/** Every word of the kernel (crates/ck-live) for a broken shape, and one it may get later. */
const BROKEN = ['a curve leaves its faces', 'faces run into each other', 'edges leave their faces', 'an edge vanishes', 'the blended body is broken', 'a face has no triangles', 'something new'];
const WHOLE = ['the structure changes near here', 'no third sample', 'the samples lie evenly', 'the samples disagree'];

const arr = (data: ArrayLike<number>) => ({ data });
const mesh = () => ({ positions: arr(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])), normals: arr(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1])), triCounts: arr([1]), edges: arr([]), edgeCounts: arr([]), edgePts: arr([]) });
type Say = (s: number) => { kind?: string; proven: boolean; why: string | null; err?: number | null };

/** `draw`: what the reply with the picture holds besides, for the whole request. */
function world(say: Say, builds = true, draw: (m: Record<string, unknown>) => object = () => ({ frame: 1, full: true, faces: [{ id: 'top' }], edges: [], changedFaces: [0], mesh: mesh() })) {
  const built = new Set<number>(), k = twoStep((m) => {
    if (m.type === 'liveImport') { built.add(m.s as number); return { ok: true, result: { ok: true, done: true, topo: 'a' } }; }
    if (m.type === 'liveNeed') return { ok: true, result: { need: [], done: true } };
    if (m.type !== 'liveFrame') return { ok: true, result: {} };
    const s = m.s as number, v = built.has(s) ? { kind: 'exact', proven: true, why: null, err: 0 } : { kind: 'replay', err: 0.1, ...say(s) };
    return { ok: true, result: { ...v, plane: { o: [0, 0, 10 + s] }, ...(m.mesh === false ? {} : draw(m)) } };
  });
  const seed = () => ({ errors: builds ? [] : ['F1:broken'], data: new Uint8Array(1), topo: 'a' });
  const port = { call: async () => ({ ok: true, result: {} }), make: async () => seed() };
  const planner = {
    base: { errors: [], size: 20, byId: new Map([['top', { n: [0, 0, 1], off: 10 }]]) }, part: { features: [{ id: 'F1', type: 'extrude' }] }, reach: 5, far: 12, probe: 1,
    pool: { ports: [port, port], seats: () => [{ ...port, take: async () => ({ port, back: () => {} }) }], tell: () => {}, wake: () => {}, hold: () => {} },
    seeds: async () => [{ s: 0, errors: [], data: new Uint8Array(1), topo: 'a' }], sample: async () => seed(),
  } as never;
  const plan = (id: string) => ({ id, range: [-9, 30], docAt: () => ({ features: [] }), solver: { face: 'top', range: [-9, 30], can: () => true, docAt: () => ({ features: [] }), seeds: [] } }) as unknown as PullPlan;
  return { k, planner, plan };
}
const wait = (ms = 25) => new Promise((r) => setTimeout(r, ms));

describe('a picture is asked for in two steps', () => {
  it('knows which words mean that the shape itself is sound', () => {
    expect(BROKEN.filter((why) => drawable({ proven: false, why }))).toEqual([]);
    expect(WHOLE.every((why) => drawable({ proven: false, why }))).toBe(true);
    expect([drawable({ proven: true, why: null }), drawable({ proven: false, why: null })]).toEqual([true, false]);
  });
  for (const why of [...BROKEN, ...WHOLE]) for (const builds of [true, false]) it(`"${why}", ${builds ? 'builds' : 'does not build'}: first frame, guess, step to a built place, plan change, release and again, restart`, async () => {
    const { k, planner, plan } = world((s) => (Math.round(s * 10) % 3 ? { proven: false, why } : { proven: true, why: null }), builds);
    const shelf = new PullShelf(k, planner, () => [0.5, -0.5, 1, 2.1]), kinds = new Set<string>();
    const drag = async (src: PullSource, from: number) => { src.hold(true); for (let i = 0; i < 12; i++) { const d = from + i * 0.7; src.aim(d); kinds.add(src.frame(d, i % 2 > 0).kind); await wait(4); } };
    const a = plan('A'), b = plan('B');
    let src = shelf.take(a);
    src.frame(1, true);                                          // before anything is there
    await wait();
    await drag(src, 0.1);                                        // the first frame, guesses, steps
    src.close(); src = shelf.take(b); await wait();              // another meaning
    await drag(src, 0.2);
    src.hold(false); src.rewind(); src.close();                  // let go
    src = shelf.take(a); await wait(); await drag(src, -2);      // and once more
    k.life++;                                                    // the kernel was started again in the middle
    await drag(src, 3); await wait(); await drag(src, 5);
    shelf.close();
    expect(k.wrong).toEqual([]);
    expect(k.firsts).toBeGreaterThan(20);
    expect(k.pictures).toBeGreaterThan(3);
    if (BROKEN.includes(why)) expect(kinds.has('guess')).toBe(false);
  });
  it('the guard notices a picture in one step, and one of a broken shape', () => {
    const k = twoStep(() => ({ ok: true, result: { kind: 'replay', proven: false, why: BROKEN[1] } })), m = { type: 'liveFrame', path: 'p', s: 1 };
    k.answer(m);
    k.answer({ ...m, mesh: false }); k.answer(m);
    expect(k.wrong).toEqual(['1: in one step', `1: ${BROKEN[1]}`]);
  });
  it('nobody but PullSource asks for frames in the page and the app', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !/\.test\.|testing/.test(f.name)).map((f) => `${f.parentPath}/${f.name}`);
    const root = process.cwd() + '/', hit = ['packages/live-view/src', 'apps/try/src', 'apps/cad/src/livePull', 'packages/viewport/src'].flatMap((d) => files(root + d)).filter((f) => /type: 'liveFrame'|feed\??\.frame\(|openPart|pullOf\(/.test(readFileSync(f, 'utf8')));
    expect(hit.map((f) => f.split('/').at(-1))).toEqual(['pullSource.ts']);
  });
});

describe('only what changed is redrawn', () => {
  // a kernel with four faces, each with its own height at every travel: the pulled one always moves, the others in steps at different places. As the real
  // one does, it sends the faces that differ from the frame named in `since`, or all.
  const at = (s: number): number[] => [10 + s, Math.floor(s), Math.floor(s / 1.5 + 0.4), Math.floor((s + 0.7) / 2.3)], names = ['top', 'a', 'b', 'c'];
  /** `late`: the reply with the picture calls the frame broken, though the first answer did not. */
  const kernel = (late: (s: number) => boolean) => {
    const sent = new Map<number, number>();
    let no = 0;
    return (m: Record<string, unknown>): object => {
      const s = m.s as number, old = sent.get(m.since as number), now = at(s), was = old === undefined ? null : at(old), which = [0, 1, 2, 3].filter((i) => !was || was[i] !== now[i]);
      sent.set(++no, s);
      return { ...(late(s) ? { proven: false, why: 'a face has no triangles' } : {}), frame: no, full: !was, faces: names.map((id) => ({ id })), edges: [], changedFaces: which,
        mesh: { ...mesh(), positions: arr(Float32Array.from(which.flatMap((i) => [0, 0, now[i], 1, 0, now[i], 0, 1, now[i]]))), normals: arr(Float32Array.from(which.flatMap(() => [0, 0, 1, 0, 0, 1, 0, 0, 1]))), triCounts: arr(which.map(() => 1)) } };
    };
  };
  const n = (s: number): number => Math.round(s * 10);
  const held: Array<[string, Say, (s: number) => boolean]> = [
    ['held by the first answer', (s) => (n(s) % 3 ? { proven: false, why: 'faces run into each other' } : { proven: true, why: null }), () => false],
    ['held when the picture was already made', () => ({ proven: true, why: null }), (s) => n(s) % 3 !== 0],
    ['a doubtful picture that is not shown', (s) => (n(s) % 3 ? { proven: false, why: 'the samples disagree' } : { proven: true, why: null }), () => false],
  ];
  for (const [what, say, late] of held) for (const builds of [true, false]) it(`a face that changed while a frame was held is drawn with the next picture: ${what}, ${builds ? 'builds' : 'does not build'}`, async () => {
    const { k, planner, plan } = world(say, builds, kernel(late)), src = new PullSource(k, planner, plan('A')), screen = new Map<string, number>();
    let shown = 0, less = 0;
    await wait();
    src.hold(true);
    for (let i = 1; i <= 60; i++) {
      const d = (i <= 40 ? i : 80 - i) / 10;                      // out, and part of the way back
      src.aim(d);
      const f = src.frame(d, false);
      if (i % 5 === 0) await wait(2);
      if (!f.change) continue;
      shown++;
      if (f.change.faces.length < 4) less++;
      for (const x of f.change.faces) screen.set(x.name, x.positions[2]);
      expect(names.map((id) => screen.get(id)), `the picture of ${f.d}, asked for ${d}`).toEqual(at(f.d).map(Math.fround));
    }
    src.close();
    expect(shown).toBeGreaterThan(8);
    expect(less).toBeGreaterThan(3);                              // else nothing was put to the test
  });
});

describe('what is not taken for a picture or a sample', () => {
  for (const [why, err, drawn] of [['the samples disagree', 1e-3, true], ['the samples disagree', 1.1e-3, false], ['the samples disagree', null, false], ['no third sample', 0.1, true]] as const) it(`"${why}", off by ${err}, nothing built yet: ${drawn ? 'drawn lighter' : 'held, no picture is asked for'}`, async () => {
    const { k, planner, plan } = world(() => ({ proven: false, why, err }));
    (planner as { sample: unknown }).sample = () => new Promise(() => {});                 // builds that take for ever
    const src = new PullSource(k, planner, plan('A')), got = new Set<string>();
    await wait();
    for (let i = 5; i <= 12; i++) { src.aim(i); got.add(src.frame(i, true).kind); await wait(1); }
    src.close();
    expect([got.has('guess'), k.pictures > 0]).toEqual([drawn, drawn]);
    expect(got.has('between')).toBe(false);                                              // never as a proven one
  });
  it('a sample the kernel in the page could not read is not counted as there', async () => {
    const { k, planner, plan } = world(() => ({ proven: false, why: 'no third sample' })), say = k.answer.bind(k), tried: number[] = [];
    k.answer = (m, block) => { if (m.type === 'liveImport' && m.s !== 0) { tried.push(m.s as number); return { ok: true, result: { ok: false, done: true, error: 'noMold' } }; } return say(m, block); };
    const src = new PullSource(k, planner, plan('A')), has = () => (src as unknown as { feed: { samples: number[] } }).feed.samples;
    await wait();
    src.hold(true);
    for (let i = 1; i <= 10; i++) { src.aim(i / 2); src.frame(i / 2, false); await wait(4); }
    expect(tried.length).toBeGreaterThan(0);
    expect(has()).toEqual([0]);
    src.close();
  });
});
