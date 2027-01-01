import { afterEach, describe, expect, it, vi } from 'vitest';
import { PullDrag, HOLD_MS } from './drag';
import { FrameMeter } from './meter';
import { FacePull, pullText, stopsOf, tidyStep, type PullDone, type PullHost, type PullSink, type PullState } from './facePull';
import { insideOut } from './pullSource';
import { readLabel, usersOf } from './solver';
import type { FrameSource, LiveFrame, PartJson, PlanResult, PullPlan } from './types';
import type { ReplyBody } from './mesh';

const change = { faces: [], edges: [] };
const frame = (d: number, kind: LiveFrame['kind'] = 'between'): LiveFrame => ({ d, kind, err: 0, change: kind === 'none' ? null : change });
const source = (f: (d: number, guess: boolean) => LiveFrame): FrameSource & { closed: boolean } => ({
  closed: false, onBetter: null, stats: { builds: 0, failed: 0, buildMs: 0 }, limits: () => [-9, 30], frame: f, aim: () => {}, rewind: () => {}, close() { this.closed = true; },
});
/** Screen refreshes made by hand. */
function screen() {
  let next: ((t: number) => void) | null = null, t = 0;
  return { raf: (fn: (t: number) => void) => { next = fn; return 1; }, cancelRaf: () => { next = null; }, tick: (n = 1) => { for (let i = 0; i < n; i++) { const f = next; next = null; t += 16; vi.advanceTimersByTime(16); f?.(t); } } };
}

afterEach(() => { vi.useRealTimers(); });

describe('PullDrag', () => {
  it('a real build beside the hand is shown, but nothing is counted until the picture asked for is there', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const s = screen(), shown: boolean[] = [];
    let there = false;
    const d = new PullDrag(source((x) => (there ? frame(x) : frame(x - 0.5, 'near'))), { show: (_c, sure) => shown.push(sure), ...s });
    d.move(5); s.tick(3);
    expect([d.state, d.settled, d.meter.read().shown, shown[0]]).toEqual(['near', false, 0, true]);
    there = true; s.tick();
    expect([d.state, d.settled, d.meter.read().shown]).toEqual(['between', true, 1]);
    expect(d.meter.read().worst).toBeGreaterThan(30);                     // the wait since the hand got there
  });
  it('shows one picture per refresh, for the newest place of the pointer', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const s = screen(), asked: number[] = [], shown: boolean[] = [];
    const d = new PullDrag(source((x) => { asked.push(x); return frame(x); }), { show: (_c, sure) => shown.push(sure), ...s });
    d.move(1); d.move(2); s.tick(); d.move(3); s.tick(4);
    expect(asked).toEqual([2, 3]);
    expect(shown).toEqual([true, true]);
    expect(d.settled).toBe(true);
    d.stop();
  });
  it('keeps the last proven picture for a moment, then shows a lighter one, then the proven one', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const s = screen(), shown: boolean[] = [];
    let proven = false;
    const d = new PullDrag(source((x, guess) => (proven ? frame(x) : guess ? frame(x, 'guess') : frame(x, 'none'))), { show: (_c, sure) => shown.push(sure), ...s });
    d.move(5); s.tick(3);
    expect(shown).toEqual([]);
    s.tick(Math.ceil(HOLD_MS / 16));
    expect(shown[0]).toBe(false);
    expect(d.settled).toBe(false);
    proven = true; s.tick(1);
    expect(shown.at(-1)).toBe(true);
    expect(d.settled).toBe(true);
    d.stop();
  });
  it('says when there is no picture at all', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const s = screen(), kinds: string[] = [];
    const d = new PullDrag(source((x) => frame(x, 'none')), { show: () => {}, onFrame: (f) => kinds.push(f.kind), ...s });
    d.move(5); s.tick(20);
    expect(kinds).toEqual(['none']);
    d.stop();
  });
});

describe('FrameMeter', () => {
  it('counts the share of pictures inside one refresh', () => {
    const m = new FrameMeter();
    for (const v of [4, 8, 16, 40]) m.shown(v);
    const r = m.read();
    expect([r.shown, r.inTime, r.worst]).toEqual([4, 0.75, 40]);
  });
});

describe('labels and numbers', () => {
  it('reads a label apart', () => {
    expect(readLabel('Width 100 mm')).toEqual({ name: 'Width', value: 100, unit: 'mm' });
    expect(readLabel('Depth, this side only 14.5 mm')?.value).toBe(14.5);
    expect(readLabel('Move block F4')).toBeNull();
  });
  it('writes the tick beside the pointer', () => {
    expect(pullText({ feature: 'F1', field: 'x', name: 'Width', from: 100, to: 132, unit: 'mm' })).toBe('Width 100 \u2192 132 mm');
    expect(pullText({ feature: 'F1', field: 'x', name: 'Width', from: 100, to: 100, unit: 'mm' })).toBe('Width 100 mm');
    expect([tidyStep(0.08), tidyStep(0.4)]).toEqual([0.1, 0.5]);
  });
  it('finds the steps that use a variable', () => {
    const part = { variables: [{ name: 'thick', expr: '6' }, { name: 'w', expr: '9' }], features: [{ id: 'F1', type: 'sketch', constraints: [{ expr: 'w/2' }] }, { id: 'F2', type: 'extrude', name: 'thick', depth: '=thick' }] } as unknown as PartJson;
    expect(usersOf(part, 'thick')).toEqual(['F2']);
    expect(usersOf(part, 'w')).toEqual(['F1']);
  });
  it('measures triangles that turned inside out', () => {
    const n = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    expect(insideOut(new Float32Array([0, 0, 0, 2, 0, 0, 0, 1, 0]), n)).toBe(0);
    expect(insideOut(new Float32Array([0, 0, 0, 0, 1, 0, 2, 0, 0]), n)).toBe(1);
  });
});

// ---- the gesture ----
const body = { box: { min: [0, 0, 0], max: [10, 10, 10] }, faces: [{ id: 'top', planar: true, normal: [0, 0, 1] }, { id: 'round' }], edges: [], mesh: { positions: [0, 0, 10, 10, 0, 10, 0, 10, 10, 0, 0, 0, 1, 0, 0, 0, 1, 0], normals: [], triFace: [0, 1] } } as unknown as ReplyBody;
const part = { features: [{ id: 'F1', type: 'extrude', depth: 10 }, { id: 'F2', type: 'extrude', depth: 4 }] } as unknown as PartJson;
const plan = (id: string, from: number, k: number): PullPlan => ({ id, label: id, numbers: [{ feature: id, field: 'depth', name: 'Depth', from, unit: 'mm', at: (d) => from + k * d }], range: [-9, 30], docAt: () => part, sideEffects: [] });

function gesture(over: Partial<PullHost> = {}) {
  const said: Array<PullState | null> = [], commits: Array<[string, number]> = [], sources: Array<ReturnType<typeof source>> = [];
  let sink: PullSink | null = null, on = false;
  const host: PullHost = {
    viewport: () => ({ setHandles: (_s, k) => { sink = k; }, updateHandle: () => {}, handleDragging: () => false, worldPerPixel: () => 0.1, live: { begin: () => (on = true), apply: () => 0, end: () => { on = false; } } }),
    part: () => part, body: () => body,
    plan: async () => ({ movable: true, plans: [plan('F1', 10, 1), plan('F2', 4, 2)] }),
    source: () => { const s = source((d) => frame(d)); sources.push(s); return s; },
    commit: async (p, d) => { commits.push([p.id, d]); }, say: (s) => { said.push(s); }, words: { looking: 'Looking' }, ...over,
  };
  const pull = new FacePull(host);
  return { pull, said, commits, sources, sink: () => sink!, live: () => on };
}
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

describe('the arrow under a resting pointer', () => {
  it('stays while the pointer is on it, and goes soon after it left', async () => {
    vi.useFakeTimers();
    try {
      let on = false;
      const g = gesture({ viewport: () => ({ setHandles: () => {}, updateHandle: () => {}, handleDragging: () => false, handleHovered: () => on, worldPerPixel: () => 0.1, live: { begin: () => true, apply: () => 0, end: () => {} } }) });
      g.pull.hover('top');
      await vi.advanceTimersByTimeAsync(200);
      expect(g.pull.state?.face).toBe('top');
      on = true;
      g.pull.hover(null);
      await vi.advanceTimersByTimeAsync(5000);
      expect(g.pull.state?.face).toBe('top');
      on = false;
      await vi.advanceTimersByTimeAsync(200);
      expect(g.pull.state).toBe(null);
    } finally { vi.useRealTimers(); }
  });
});

describe('pullText', () => {
  it('says how far the face went when the history has no number for it', () => {
    const n = { feature: 'F4', field: 'e2', name: 'All 7 fins', from: 0, unit: 'mm', travel: true };
    expect([pullText({ ...n, to: 1.5 }), pullText({ ...n, to: -2 }), pullText({ ...n, to: 0 })]).toEqual(['All 7 fins +1.5 mm', 'All 7 fins \u22122 mm', 'All 7 fins']);
  });
});

describe('stopsOf', () => {
  it('lists the travels at which the number is a whole step, the nearest first, inside the plan and the reach', () => {
    const p = { ...plan('F1', 3.7, 1), range: [-3.7, 9.25] as [number, number] };
    const s = stopsOf(p, 0.37, 2);                                       // steps of 0.5: 4.0, 3.5, 4.5, 3.0 ...
    expect(s.map((d) => +(3.7 + d).toFixed(6))).toEqual([3.5, 4, 3, 4.5, 2.5, 5, 2, 5.5]);
    expect(stopsOf(p, 0.01, 50, 40).length).toBeLessThanOrEqual(40);
  });
});

describe('FacePull', () => {
  it('point, pull, let go: one edit at the tidy number', async () => {
    const g = gesture();
    g.pull.pin('top'); await settle();
    expect(g.pull.state).toMatchObject({ phase: 'ready', face: 'top', chosen: 0 });
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [3, 0, 5.1337]);
    expect(g.live()).toBe(true);
    expect(g.sink().format('pull', 0)).toBe('Depth 10 \u2192 15.1 mm');
    g.sink().onCommit('pull', 0, [3, 0, 5.1337]); await settle();
    expect(g.commits).toHaveLength(1);
    expect(g.commits[0][1]).toBeCloseTo(5.1);
    expect([g.live(), g.pull.state, g.sources[0].closed]).toEqual([false, null, true]);
  });
  it('a typed number is kept as typed', async () => {
    const g = gesture();
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 2.37]); await settle();
    expect(g.commits[0][1]).toBeCloseTo(2.37, 9);
  });
  it('Esc puts everything back and nothing is edited', async () => {
    const g = gesture();
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 4]); g.sink().onCancel('pull'); await settle();
    expect(g.commits).toEqual([]);
    expect(g.live()).toBe(false);
    expect(g.pull.state).toMatchObject({ phase: 'ready', d: 0 });
  });
  it('Tab takes the next meaning at the same place of the pointer', async () => {
    const g = gesture();
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 3]);
    g.pull.next(); await settle();
    expect(g.pull.state).toMatchObject({ chosen: 1, phase: 'pulling' });
    expect(g.pull.state!.numbers[0].to).toBeCloseTo(10);
    expect(g.live()).toBe(true);
    expect(g.sources[0].closed).toBe(true);
  });
  it('stops at the end of what the plan allows', async () => {
    const g = gesture();
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, -20]);
    expect(g.pull.state).toMatchObject({ d: -9, atEnd: true });
  });
  it('leaves other handles alone when they took the arrow\'s place', async () => {
    const set: unknown[] = [], g = gesture({ viewport: () => ({ setHandles: (s) => { set.push(s); }, updateHandle: () => {}, handleDragging: () => false, worldPerPixel: () => 0.1, live: { begin: () => true, apply: () => 0, end: () => {} } }) });
    g.pull.pin('top'); await settle();
    const n = set.length;
    g.pull.reset(true);
    expect(set).toHaveLength(n);
    g.pull.reset();
    expect(set.at(-1)).toBeNull();
  });
  it('shows the first meaning at once and adds the others when they are known', async () => {
    let done: (p: PullPlan[]) => void = () => {};
    const g = gesture({ plan: async () => ({ movable: true, plans: [plan('F1', 10, 1)], more: () => new Promise((r) => { done = r; }) }) });
    g.pull.pin('top'); await settle();
    expect(g.pull.state!.plans).toHaveLength(1);
    done([plan('F1', 10, 1), plan('F2', 4, 2)]); await settle();
    expect(g.pull.state!.plans.map((p) => p.id)).toEqual(['F1', 'F2']);
  });
  it('takes the next meaning when the first cannot go that way at all, unless it was picked by hand', async () => {
    const make = () => gesture({ source: (p) => ({ ...source((d) => frame(d)), limits: () => (p.id === 'F1' ? [-9, 0.01] : p.range) }) });
    const g = make();
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 6]); await settle();
    expect(g.pull.state).toMatchObject({ chosen: 1, d: 6 });
    const h = make();
    h.pull.pin('top'); await settle();
    await h.pull.choose(0);
    h.sink().onStart('pull'); h.sink().onDrag('pull', 0, [0, 0, 6]); await settle();
    expect(h.pull.state).toMatchObject({ chosen: 0, atEnd: true });
  });
  it('stays with a meaning whose end is still being looked for', async () => {
    let known = false;
    const g = gesture({ source: (p) => ({ ...source((d) => frame(d)), limits: () => (p.id === 'F1' ? [-9, 0.01] : p.range), ended: () => known }) });
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 6]); await settle();
    expect(g.pull.state).toMatchObject({ chosen: 0, atEnd: true });
    known = true;
    g.sink().onDrag('pull', 0, [0, 0, 6.1]); await settle();
    expect(g.pull.state!.chosen).toBe(1);
  });
  it('let go where it cannot be built: nothing is changed, and nothing shorter without a place that was seen to work', async () => {
    const short: number[] = [], g = gesture({ commit: async () => false, shorter: async (_p, d) => { short.push(d); } });
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 6]); await settle();
    expect([short, g.pull.state]).toEqual([[], null]);
  });
  it('goes back to the first meaning when none of them goes that way', async () => {
    const g = gesture({ source: (p) => ({ ...source((d) => frame(d)), limits: () => [p.range[0], 0.01] as [number, number] }) });
    g.pull.pin('top'); await settle();
    g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 6]);
    for (let k = 0; k < 6; k++) await settle();
    expect(g.pull.state).toMatchObject({ chosen: 0, atEnd: true });
  });
  describe('a press before the plan is there', () => {
    const slow = (over: Partial<PullHost> = {}) => {
      let give: (r: PlanResult) => void = () => {};
      const g = gesture({ plan: () => new Promise<PlanResult>((r) => { give = r; }), ...over });
      return { ...g, give: (r: PlanResult = { movable: true, plans: [plan('F1', 10, 1)] }) => give(r) };
    };
    it('takes hold at once, lights the face, and catches up with the hand', async () => {
      const g = slow();
      expect(g.pull.press('top')).toBe('hold');
      expect([g.live(), g.pull.state?.phase]).toEqual([true, 'looking']);
      await settle();
      g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 4]);
      expect(g.commits).toEqual([]);
      g.give(); await settle();
      expect(g.pull.state).toMatchObject({ phase: 'pulling', d: 4 });
      expect(g.live()).toBe(true);
      expect(g.sink().format('pull', 0)).toBe('Depth 10 \u2192 14 mm');
      g.sink().onCommit('pull', 0, [0, 0, 6]); await settle();
      expect(g.commits).toHaveLength(1);
      expect(g.commits[0][1]).toBeCloseTo(6);
    });
    it('let go before the plan is there, the pull is finished where the hand let go', async () => {
      const g = slow();
      g.pull.press('top'); await settle();
      g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 5]); g.sink().onCommit('pull', 0, [0, 0, 5]); await settle();
      expect([g.commits.length, g.pull.waiting, g.live()]).toEqual([0, true, true]);
      expect(g.pull.press('top')).toBe('block');                       // one pull at a time
      g.give(); await settle();
      expect(g.commits).toEqual([['F1', 5]]);
      expect([g.pull.state, g.live(), g.pull.waiting]).toEqual([null, false, false]);
    });
    it('Esc after letting go calls it off', async () => {
      const g = slow();
      g.pull.press('top'); await settle();
      g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 5]);
      expect(g.pull.callOff()).toBe(true);
      expect(g.pull.callOff()).toBe(false);
      g.give(); await settle();
      expect([g.commits.length, g.live(), g.pull.state?.phase]).toEqual([0, false, 'ready']);
    });
    it('when nothing moves the face, it is put back and says why, and pressing it again does not turn the view', async () => {
      const g = slow();
      g.pull.press('top'); await settle();
      g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 5]);
      g.give({ movable: false, reason: 'Because.' }); await settle();
      expect(g.pull.state).toMatchObject({ phase: 'fixed', reason: 'Because.' });
      expect([g.commits.length, g.live(), g.pull.press('top')]).toEqual([0, false, 'block']);
    });
    it('a click puts the light out again; a round face or empty space is not for the pull', async () => {
      const g = slow();
      expect([g.pull.press(null), g.pull.press('round')]).toEqual([null, null]);
      g.pull.press('top');
      g.pull.pressDone();
      expect(g.live()).toBe(false);
    });
  });
  describe('the others are not known yet', () => {
    const wait = (known = true) => {
      let done: (p: PullPlan[]) => void = () => {};
      const g = gesture({ plan: async () => ({ movable: true, plans: [plan('F1', 10, 1)], more: () => new Promise((r) => { done = r; }) }),
        source: (p) => ({ ...source((d) => frame(d)), limits: () => (known && p.id === 'F1' ? [-9, 0.01] : p.range) }) });
      return { ...g, done: () => done([plan('F1', 10, 1), plan('F2', 4, 2)]) };
    };
    it('the first meaning stays, whatever is found later', async () => {
      const g = wait(false);
      g.pull.pin('top'); await settle();
      g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 4]);
      g.done(); await settle();
      expect(g.pull.state).toMatchObject({ chosen: 0, d: 4, plans: [{ id: 'F1' }, { id: 'F2' }] });
      g.sink().onCommit('pull', 0, [0, 0, 4]); await settle();
      expect(g.commits).toEqual([['F1', 4]]);
    });
    it('no number is said where the first does not go, and nothing is saved before they are all known', async () => {
      const g = wait();
      g.pull.pin('top'); await settle();
      g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 6]);
      expect(g.pull.state).toMatchObject({ unsure: true, numbers: [], chosen: 0 });
      expect(g.sink().format('pull', 0)).toBe('Looking');
      g.sink().onCommit('pull', 0, [0, 0, 6]); await settle();
      expect([g.commits.length, g.pull.waiting]).toEqual([0, true]);
      g.done(); for (let k = 0; k < 6; k++) await settle();
      expect(g.commits).toEqual([['F2', 6]]);
      expect([g.pull.waiting, g.pull.state]).toEqual([false, null]);
    });
    it('Esc while it waits calls it off', async () => {
      const g = wait();
      g.pull.pin('top'); await settle();
      g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 6]);
      expect(g.pull.callOff()).toBe(true);
      g.done(); for (let k = 0; k < 6; k++) await settle();
      expect([g.commits.length, g.pull.state?.phase, g.pull.state?.unsure]).toEqual([0, 'ready', undefined]);
    });
  });
  describe('all equal shapes or only one', () => {
    const all = { ...plan('F1', 10, 1), id: 'all', scope: 'matching' as const, pair: 'one', count: 7, moves: ['side'] }, one = { ...plan('F1', 10, 1), id: 'one', scope: 'one' as const, pair: 'all' };
    const make = (over: Partial<PullHost> = {}) => {
      const told: Array<PullDone | null> = [], again: Array<[string, number]> = [], lit: string[][] = [];
      const g = gesture({ plan: async () => ({ movable: true, plans: [all, one] }), sayDone: (x) => { told.push(x); }, instead: async (p, d) => { again.push([p.id, d]); return true; },
        viewport: () => ({ setHandles: (_s, k) => { hands = k; }, updateHandle: () => {}, handleDragging: () => false, worldPerPixel: () => 0.1, live: { begin: () => true, apply: () => 0, end: () => {}, glow: (f) => { lit.push(f); } } }), ...over });
      let hands: PullSink | null = null;
      return { ...g, told, again, lit, sink: () => hands! };
    };
    const pullIt = async (g: ReturnType<typeof make>) => { g.pull.pin('top'); await settle(); g.sink().onStart('pull'); g.sink().onCommit('pull', 0, [0, 0, 5]); for (let k = 0; k < 3; k++) await settle(); };
    it('lights what moves along while pointed at, and not while pulling', async () => {
      const g = make();
      g.pull.pin('top'); await settle();
      expect(g.lit.at(-1)).toEqual(['side']);
      await g.pull.choose(1);
      expect(g.lit.at(-1)).toEqual([]);
      await g.pull.choose(0);
      g.sink().onStart('pull');
      expect(g.lit.at(-1)).toEqual([]);
    });
    it('after letting go the same pull can be changed over, and back', async () => {
      const g = make();
      await pullIt(g);
      expect(g.commits).toEqual([['all', 5]]);
      expect(g.pull.done).toMatchObject({ chosen: 0, d: 5, busy: false });
      await g.pull.instead(1);
      expect(g.pull.done).toMatchObject({ chosen: 1, busy: false });
      await g.pull.instead(1);                                            // already that one
      await g.pull.instead(0);
      expect(g.again).toEqual([['one', 5], ['all', 5]]);
      expect(g.commits).toHaveLength(1);
    });
    it('stays as it was when the other choice cannot be built, and is over when the next pull starts', async () => {
      const g = make({ instead: async () => false });
      await pullIt(g);
      await g.pull.instead(1);
      expect(g.pull.done?.chosen).toBe(0);
      g.pull.pin('top'); await settle();
      expect(g.pull.done).not.toBeNull();
      g.sink().onStart('pull');
      expect([g.pull.done, g.told.at(-1)]).toEqual([null, null]);
    });
    it('gives way to only one, and says so, when all together cannot be built any further', async () => {
      const g = make({ source: (p) => ({ ...source((d) => frame(d)), limits: () => (p.id === 'all' ? [-9, 2] : p.range) as [number, number] }) });
      g.pull.pin('top'); await settle();
      g.sink().onStart('pull'); g.sink().onDrag('pull', 0, [0, 0, 6]); await settle();
      expect(g.pull.state).toMatchObject({ chosen: 0, d: 2, atEnd: true });
      await new Promise((r) => setTimeout(r, 600));
      expect(g.pull.state).toMatchObject({ chosen: 1, d: expect.closeTo(6), alone: { d: 2, count: 7 } });
      await g.pull.choose(0);                                             // asked for by hand: it stays, at its end
      g.sink().onDrag('pull', 0, [0, 0, 6]); await new Promise((r) => setTimeout(r, 600));
      expect(g.pull.state).toMatchObject({ chosen: 0, d: 2 });
      expect(g.pull.state!.alone).toBeUndefined();
    });
    it('is not offered after a pull that was not made', async () => {
      const g = make({ commit: async () => false });
      await pullIt(g);
      expect(g.pull.done).toBeNull();
    });
  });
  it('says why a face does not move', async () => {
    const g = gesture({ plan: async () => ({ movable: false, reason: 'It stands on the Top plane.' }) });
    g.pull.pin('top'); await settle();
    expect(g.pull.state).toMatchObject({ phase: 'fixed', reason: 'It stands on the Top plane.' });
    g.pull.pin('round'); await settle();
    expect(g.pull.state?.reason).toContain('not flat');
  });
});
