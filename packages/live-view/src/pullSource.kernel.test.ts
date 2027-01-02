// The live picture against the real kernel: every frame that says it is proven must be the part a full rebuild gives, for the part file the
// commit would save. Goes through the same classes the app uses: planner, PullSource, the viewport's live buffers.
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { factsOf, Pool, WasmKernel, type Port } from '@kit/live-pull';
import { decodeReply, toKernelReply } from '@ck/kernel-client/protocol';
import { sampleBy } from '../../live-pull/src/live';
import { LiveBody } from '../../viewport/src/liveLayer';
import { Base, BASE } from './base';
import { shapeOf, type ReplyBody } from './mesh';
import { Planner } from './planner';
import { PullSource, hasLiveFrames } from './pullSource';
import { twoStep } from './twoStep.testing';
import type { KernelReply, PartJson } from './types';

const root = process.cwd() + '/', wasm = process.env.CK_WASM ?? root + 'apps/cad/public/kernel/ck_wasm.wasm';
const partOf = (id: string) => JSON.parse(readFileSync(`${root}apps/try/parts/${id}.ckpart`, 'utf8')) as PartJson;
const answer = (k: WasmKernel) => (msg: Record<string, unknown>, block?: Uint8Array): KernelReply => toKernelReply(decodeReply(k.raw(JSON.stringify({ id: 1, msg }), block)).value as { ok?: unknown });
let front: ReturnType<typeof twoStep>, build: ReturnType<typeof answer>, pool: Pool, able = false;
/** What the building kernel handed over: bytes, by the features of the part. */
const sizes = new Map<string, number>();
let whole: Port;

beforeAll(async () => {
  if (!existsSync(wasm)) return;
  const mod = new WebAssembly.Module(readFileSync(wasm)), w = new WasmKernel(mod);
  front = twoStep(answer(new WasmKernel(mod)));
  build = answer(w);
  // as worker.ts does it
  const base = new Base(), made = (part: unknown, like?: string) => { const s = sampleBy((m) => w.call(m), part as never, like); if (s) sizes.set(JSON.stringify(part), s.data.length); return s; };
  const port: Port = {
    base: (block) => base.set(w, block),
    call: async (m, block) => { if (m.type === 'liveClose' && m.path === BASE) { base.drop(w); return { ok: true }; } const r = build(m, block); return { ok: r.ok, result: r.result }; },
    make: async (part, like) => made(part, like),
    look: async (part) => { const a = w.call({ type: 'regen', tag: 'pull', part }); return { facts: a.ok ? factsOf(a.result) : null, seed: a.ok ? made(part, base.like) : null }; },
  };
  whole = port;
  pool = new Pool([port]);
  able = await hasLiveFrames({ request: async (m) => front.answer(m) });
}, 60000);

function bodyOf(b: ReplyBody): LiveBody {
  const pos: number[] = [], nor: number[] = [], ranges: Array<{ name: string; start: number; count: number }> = [], s = shapeOf(b);
  for (const [name, g] of s.faces) { ranges.push({ name, start: pos.length / 3, count: g.positions.length / 3 }); pos.push(...g.positions); nor.push(...g.normals); }
  const edges = [...s.edges].map(([key, seg]) => ({ key, pts: Array.from({ length: seg.length / 6 + (seg.length ? 1 : 0) }, (_, i) => [...(i ? seg.subarray(i * 6 - 3, i * 6) : seg.subarray(0, 3))]) }));
  return new LiveBody({ positions: new Float32Array(pos), normals: new Float32Array(nor), ranges } as never, edges, new THREE.BufferGeometry());
}

describe('live frames are the part itself', () => {
  for (const [id, face, to] of [['corner-bracket', 'F2.C1', 12], ['bearing-plate', 'F2.S.e2', 9], ['bench-clevis', 'F2.S.e2', 4], ['vent-panel', 'F5.S.e2', 3], ['grip-knob', 'F5.S.e2', 6]] as const) {
    it(`${id}, ${face}`, async (ctx) => {
      if (!able) { ctx.skip(); return; }
      const part = partOf(id), reply = build({ type: 'regen', tag: 'main', part }).result as { body: ReplyBody }, planner = new Planner(pool, part, reply), r = await planner.plan(face);
      if (!r.movable) throw new Error(r.reason);
      const plan = r.plans[0], b = reply.body, size = Math.hypot(...b.box.max.map((v, i) => v - b.box.min[i])), live = bodyOf(b);
      const src = new PullSource(front, planner, plan);
      src.hold(true);
      let sure = 0;
      for (let i = 1; i <= 24; i++) {
        const d = Math.round((to * i) / 24 * 1e3) / 1e3;
        src.aim(d);
        await new Promise((f) => setTimeout(f, 5));
        const f = src.frame(d, false);
        if (!f.change || f.kind === 'guess') continue;
        live.apply(f.change);
        sure++;
        const full = shapeOf((build({ type: 'regen', tag: 'check', part: plan.docAt(f.d) }).result as { body: ReplyBody }).body), apart = await live.distanceTo(full);
        expect(apart, `at ${d}`).not.toBeNull();
        expect(apart!, `at ${d}`).toBeLessThan(size * 1e-3);               // two builds may cut a curve at other places
      }
      src.close(); planner.close();
      expect(sure).toBeGreaterThan(9);
      expect(front.wrong).toEqual([]);                                     // no picture without its first answer
    }, 90000);
  }
});

describe('samples that say only what differs from the part as it lies there', () => {
  const deep = (part: PartJson) => part.features.find((f) => f.type === 'extrude' && typeof f.depth === 'number')!;
  it('are small, and after a release they are made against the new part, not the one before', async (ctx) => {
    if (!able) { ctx.skip(); return; }
    let part = partOf('bench-heat_sink');
    for (let turn = 0; turn < 2; turn++) {
      const reply = build({ type: 'regen', tag: 'main', part }).result, planner = new Planner(pool, part, reply);
      const at = (d: number) => ({ ...part, features: part.features.map((f) => (f.id === deep(part).id ? { ...f, depth: (f.depth as number) + d } : f)) }) as PartJson;
      const zero = (await planner.sample(part))!;
      await new Promise((f) => setTimeout(f, 0));
      const next = (await planner.sample(at(2)))!, path = `turn${turn}`;
      expect(next.topo).toBe(zero.topo);
      expect(next.data.length).toBeLessThan(zero.data.length / 4);
      expect(sizes.get(JSON.stringify(part))).toBeGreaterThan(next.data.length * 4);              // the first one whole
      for (const [s, x] of [[0, zero], [2, next]] as const) expect((front.answer({ type: 'liveImport', path, s }, x.data).result as { ok?: boolean }).ok).not.toBe(false);
      expect(front.answer({ type: 'liveFrame', path, s: 2, mesh: false }).result).toMatchObject({ kind: 'exact', proven: true });
      planner.close();
      part = at(2);                                                       // let go here
    }
  }, 60000);
  it('are asked for once more, whole, when the page has another first sample', async (ctx) => {
    if (!able) { ctx.skip(); return; }
    const part = partOf('bench-heat_sink'), planner = new Planner(pool, part, build({ type: 'regen', tag: 'main', part }).result);
    const at = (d: number) => ({ ...part, features: part.features.map((f) => (f.id === deep(part).id ? { ...f, depth: (f.depth as number) + d } : f)) }) as PartJson;
    await planner.sample(part); await new Promise((f) => setTimeout(f, 0));
    const small = (await planner.sample(at(2)))!;
    front.answer({ type: 'liveClose', path: 'turn0' }); front.answer({ type: 'liveClose', path: 'turn1' });
    // the kernel says yes to the request and no in the answer: this is what `refused` in pullSource.ts looks at
    expect(front.answer({ type: 'liveImport', path: 'other', s: 2 }, small.data)).toMatchObject({ ok: true, result: { ok: false, error: 'noMold' } });
    planner.close();
  }, 60000);
});

describe('a build that hands back nothing', () => {
  // a worker that stopped, or a kernel that gave no reply, hands back no sample at all: that says nothing about the part
  for (const nth of [1, 2, 3, 4, 5, 6, 8, 10]) {
    it(`is not taken for the end of the pull (build ${nth} lost): all seven fins of the heat sink still go the whole way`, async (ctx) => {
      if (!able) { ctx.skip(); return; }
      let count = 0, armed = false, lost = '';
      const lossy = new Pool([{ ...whole, make: async (part, like) => { if (armed && ++count === nth) { lost = new Error().stack!.split('\n').slice(2, 6).join(' | '); return null; } return whole.make!(part, like); } }]);
      const part = partOf('bench-heat_sink'), planner = new Planner(lossy, part, build({ type: 'regen', tag: 'main', part }).result);
      const r = await planner.plan('F5.S.e15');
      if (!r.movable) throw new Error(r.reason);
      const plan = (await r.more!()).find((p) => p.scope === 'matching' && p.count === 7)!;
      const way = plan.range[1] > -plan.range[0] ? 1 : -1;
      armed = true;
      const src = new PullSource(front, planner, plan);
      src.hold(true);
      for (let i = 1; i <= 60; i++) { const to = way * Math.min(9, i / 4); src.aim(to); await new Promise((f) => setTimeout(f, 10)); src.frame(to, false); }
      const [lo, hi] = src.limits(), got = way > 0 ? hi : -lo;
      src.close(); planner.close();
      expect(got, `lost in ${lost}`).toBeGreaterThanOrEqual(8);
    }, 90000);
  }
});
