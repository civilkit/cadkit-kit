// The picture of a broken shape is never asked for.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { LivePull, SAME, safeFrame, type Port } from './live';
import type { Plan } from './types';

describe('a frame in two steps', () => {
  it.each([['faces run into each other', 1], ['an edge vanishes', 1], ['something new', 1], ['the structure changes near here', 2], [null, 2]])('%s', (why, times) => {
    const asked: unknown[] = [];
    safeFrame((m) => { asked.push(m.mesh); return { ok: true, result: { kind: 'replay', proven: !why, why } }; }, { type: 'liveFrame', path: 'p', s: 1 });
    expect(asked).toEqual([false, undefined].slice(0, times));
  });
});

describe('a picture that takes the place of another', () => {
  it('says what changed since the one that was seen, not since the one it replaces', async () => {
    const built = new Set<number>([0]), since: unknown[] = [];
    let no = 0;
    const front = { call(m: Record<string, unknown>) {
      if (m.type === 'liveSample') { built.add(m.s as number); return { ok: true, result: { ok: true, errors: [], topo: 'a' } }; }
      if (m.type !== 'liveFrame') return { ok: true, result: { need: [], done: true } };
      if (m.mesh !== false) since.push(m.since);
      const proven = built.has(m.s as number);
      return { ok: true, result: { kind: proven ? 'exact' : 'replay', proven, why: proven ? null : 'no third sample', frame: ++no, ...(m.mesh === false ? {} : { mesh: {} }) } };
    } };
    const plan = { face: 'f', range: [-9, 9], can: () => true, docAt: () => ({ features: [] }) } as unknown as Plan, port: Port = { call: () => new Promise(() => {}) };
    const live = new LivePull({ front, workers: [port], plan, direct: true, seeds: [{ s: 0, errors: [], data: new Uint8Array(1) }] });
    void live.grab();
    live.own = 0.01;
    const seen = await live.frame(0, {});
    const f = await live.sure(await live.frame(1, {}), performance.now() + 1000, port);
    expect(f.kind).toBe('exact');
    expect(since).toEqual([undefined, seen.reply.frame, seen.reply.frame]);
    live.close();
  });
});

it('no picture is made sure of by a build a hair beside a sample', async () => {
  let builds = 0;
  const front = { call(m: Record<string, unknown>) { if (m.type === 'liveSample') builds++; return { ok: true, result: m.type === 'liveFrame' ? { kind: 'replay', proven: false, why: 'no third sample', mesh: {} } : { ok: true, errors: [], need: [], done: true, topo: 'a' } }; } };
  const plan = { face: 'f', range: [-9, 9], can: () => true, docAt: () => ({ features: [] }) } as unknown as Plan;
  const port: Port = { call: () => new Promise(() => {}) };
  const live = new LivePull({ front, workers: [port], plan, direct: true, seeds: [0, 1.5].map((s) => ({ s, errors: [], data: new Uint8Array(1) })) });
  live.own = 1;
  void live.grab();
  for (const d of [1.5 + 1e-9, 1.4]) await live.sure(await live.frame(d, {}), performance.now() + 1000, port);
  live.close();
  expect(builds).toBe(1);
});

describe('volume and area from the samples', () => {
  const at = async (off: number) => {
    const front = { call(m: Record<string, unknown>) {
      if (m.type === 'liveSample') return { ok: true, result: { ok: true, errors: [], topo: 'a' } };
      if (m.type !== 'liveFrame') return { ok: true, result: { need: [], done: true } };
      if (m.props && m.mesh === false) return { ok: true, result: { kind: 'replay', proven: true, why: null, volume: 2, area: 2 } };
      return { ok: true, result: { kind: 'replay', proven: true, why: null, frame: 1, ...(m.mesh === false ? {} : { mesh: {}, propsDone: false, course: { volume: 1, area: 1, off } }) } };
    } };
    const plan = { face: 'f', range: [-9, 9], can: () => true, docAt: () => ({ features: [] }) } as unknown as Plan;
    const live = new LivePull({ front, workers: [{ call: () => new Promise(() => {}) }], plan, direct: true, seeds: [{ s: 0, errors: [], data: new Uint8Array(1) }] });
    void live.grab();
    const f = await live.frame(1, {});
    live.numbers(f);
    live.close();
    return f.reply.area;
  };
  it('are taken when the bound is below what may be wrong, and worked out otherwise', async () => {
    expect(SAME).toBeLessThan(1e-6);
    expect(await at(SAME / 2)).toBe(1);
    expect(await at(9.3e-6)).toBe(2);
  });
});

describe('samples while the hand moves', () => {
  const pull = (proven: (s: number) => boolean, err = 2e-3) => {
    const asked: number[] = [];
    const front = { call(m: Record<string, unknown>) {
      if (m.type === 'liveImport') return { ok: true, result: { ok: true, done: true, topo: 'a' } };
      if (m.type === 'liveNeed') return { ok: true, result: { need: [1.1, 1.2, 3.3], done: true } };
      if (m.type === 'liveFrame') { const ok = proven(m.s as number); return { ok: true, result: { kind: 'replay', mesh: {}, proven: ok, err, why: ok ? null : 'the samples disagree' } }; }
      return { ok: true, result: {} };
    } };
    const worker: Port = { call: () => new Promise(() => {}), make: (part) => { asked.push((part as unknown as { d: number }).d); return new Promise(() => {}); } };
    const plan = { face: 'f', range: [-9, 9], can: () => true, docAt: (d: number) => ({ features: [], d }) } as unknown as Plan;
    const live = new LivePull({ front, workers: [worker], plan, reach: 5, seeds: [-3, 0, 2, 4.5].map((s) => ({ s, errors: [], data: new Uint8Array(1), topo: 'a' })) });
    return { live, asked };
  };
  describe('with the hand moving', () => {
    // The hand is driven on a simulated clock: how long it has stood still decides what is built, and a busy machine must not decide that.
    const drag = async (live: LivePull, still = 0): Promise<void> => {
      await vi.advanceTimersByTimeAsync(20);                       // the samples are read
      void live.grab();
      for (let i = 1; i < 12; i++) { live.steer(i * 0.05); await vi.advanceTimersByTimeAsync(12); }
      await vi.advanceTimersByTimeAsync(still);
      live.close();
    };
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }); });
    afterEach(() => { vi.useRealTimers(); });
    it('are not built where every picture on the way is proven', async () => {
      const { live, asked } = pull(() => true);
      await drag(live);
      expect(asked.filter((d) => d > 0 && d < 4.5)).toEqual([]);
    });
    it('are built once the hand rests, proven or not', async () => {
      const { live, asked } = pull(() => true);
      await drag(live, 300);
      expect(asked.filter((d) => d > 0 && d < 4.5)).toContain(1.1);
    });
    it('are built from the first place on that is not', async () => {
      const { live, asked } = pull((s) => s < 2.6);
      await drag(live);
      expect(asked[0]).toBe(3.3);
    });
  });
  it('whose answers disagree leave the last picture standing', () => {
    const { live } = pull(() => false);
    expect(live.frame(1)).toMatchObject({ kind: 'held', proven: false });
    live.close();
  });
  it('are shown when they hardly disagree, never as proven', () => {
    const { live } = pull(() => false, 9e-4);
    expect(live.frame(1)).toMatchObject({ kind: 'replay', proven: false });
    live.close();
  });
  it('go to the end of the window on slow parts, also where rounding puts it a hair outside', async () => {
    const asked: number[] = [], reach = 20 / 3;
    const front = { call: (m: Record<string, unknown>) => ({ ok: true, result: m.type === 'liveImport' ? { ok: true, done: true, topo: 'a' } : { need: [], done: true } }) };
    const worker: Port = { call: () => new Promise(() => {}), make: (part) => { asked.push((part as unknown as { d: number }).d); return new Promise(() => {}); } };
    const plan = { face: 'f', range: [-90, 90], can: () => true, docAt: (d: number) => ({ features: [], d }) } as unknown as Plan;
    const live = new LivePull({ front, workers: [worker], plan, reach, slow: true, seeds: [-2, 0, 2].map((s) => ({ s, errors: [], data: new Uint8Array(1), topo: 'a' })) });
    void live.grab();
    for (let i = 1; i < 6; i++) { live.steer(i * 0.02); await new Promise((r) => setTimeout(r, 12)); }
    live.close();
    expect(asked[0]).toBeCloseTo(reach, 6);
  });
  it('do not run ahead of a hand whose events come in a bunch', async () => {
    const { live } = pull(() => true);
    for (let i = 1; i < 8; i++) { live.steer(i * 0.05); await new Promise((r) => setTimeout(r, 16)); }
    for (let i = 8; i < 12; i++) live.steer(i * 0.05);                              // these waited for a busy thread
    expect(live.heading(100) - 0.55).toBeLessThan(0.6);
    live.close();
  });
});
