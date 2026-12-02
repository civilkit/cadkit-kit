// A fillet radius changed and changed back must show the first shape again (the view must not keep the middle one).
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import wheel from './fixtures/wheelR5R10.json';
import { Controller, type KernelFactory, type ViewSink } from './controller';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

describe('fillet radius there and back', { skip: !process.env.CK_WASM }, () => {
  it('R2 -> R4 -> R2 shows R2 again: the volume and the drawn mesh both', async () => {
    const store = createStore();
    let last: unknown = null;
    const view: ViewSink = { setBody(b) { last = b; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(emptyPart('Box') as unknown as PartDoc);
    await c.edit([
      { op: 'add', feature: { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 40, y: 0 }, { id: 'c', x: 40, y: 40 }, { id: 'd', x: 0, y: 40 }], entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] } },
      { op: 'add', feature: { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 20 } },
    ] as never);
    const edges = c.bodyEdges().filter((e) => e.faces?.length === 2 && e.faces.every((f) => f.startsWith('F2.S.')));
    expect(edges.length).toBe(4);
    const picked = edges.map((e) => ({ faces: [...e.faces!], at: [...e.mid!] }));
    const vol = async () => (await c.massProps() as { volume: number }).volume;
    const sig = (): string => {
      const b = last as { mesh?: { positions?: ArrayLike<number> } } | null;
      const p = b?.mesh?.positions ?? [];
      let h = 0; for (let i = 0; i < p.length; i++) h = (h * 31 + Math.round(p[i]! * 1000)) | 0;
      return p.length + ':' + h;
    };
    const r = await c.edit([{ op: 'add', feature: { type: 'fillet', id: 'F3', radius: 2, edges: picked } }] as never);
    expect((r as { ok?: boolean }).ok, JSON.stringify(r).slice(0, 200)).toBe(true);
    const v2 = await vol(), s2 = sig();
    await c.edit([{ op: 'set', id: 'F3', path: 'radius', value: 4 }] as never);
    const v4 = await vol(), s4 = sig();
    expect(v4).toBeLessThan(v2);
    expect(s4).not.toBe(s2);
    await c.edit([{ op: 'set', id: 'F3', path: 'radius', value: 2 }] as never);
    expect(await vol()).toBeCloseTo(v2, 3);
    expect(sig()).toBe(s2);
  });

  it('the wheel: R10 after R5 -> R6 -> R10 again: what the edit reports, the volume and the mesh each time', async () => {
    const store = createStore();
    let last: unknown = null;
    const view: ViewSink = { setBody(b) { last = b; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(wheel as unknown as PartDoc);
    const vol = async () => (await c.massProps() as { volume: number }).volume;
    const sig = (): string => {
      const p = (last as { mesh?: { positions?: ArrayLike<number> } } | null)?.mesh?.positions ?? [];
      let h = 0; for (let i = 0; i < p.length; i++) h = (h * 31 + Math.round(p[i]! * 1000)) | 0;
      return p.length + ':' + h;
    };
    const log: string[] = [];
    const snap = async (what: string, r?: unknown) => { const x = r as { ok?: boolean; errors?: unknown[] } | undefined; log.push(`${what}: ok=${x?.ok} errors=${JSON.stringify(x?.errors ?? []).slice(0, 120)} vol=${(await vol()).toFixed(3)} sig=${sig()}`); };
    await snap('load');
    const v10 = await vol(), s10 = sig();
    await snap('set 6', await c.edit([{ op: 'set', id: 'F8', path: 'radius', value: 6 }] as never));
    const v6 = await vol(), s6 = sig();
    await snap('set 10', await c.edit([{ op: 'set', id: 'F8', path: 'radius', value: 10 }] as never));
    void log;
    expect(v6).not.toBeCloseTo(v10, 1);
    expect(await vol()).toBeCloseTo(v10, 2);
    expect(sig()).toBe(s10);
    expect(sig()).not.toBe(s6);
  });

  it('the editor route: type 6, commit; type 10, commit (the second commit follows its preview at once, as a Tab does): the view shows R10', async () => {
    const store = createStore();
    let last: unknown = null;
    const view: ViewSink = { setBody(b) { last = b; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(wheel as unknown as PartDoc);
    const tris = (): number => ((last as { mesh?: { positions?: ArrayLike<number> } } | null)?.mesh?.positions?.length ?? 0) / 9;
    const set = (v: number) => [{ op: 'set', id: 'F8', path: 'radius', value: v }] as never;
    const t10 = tris();
    for (const wait of [0, 400]) {
      // the typed value previews, then the commit follows (wait = how long the preview had before the blur)
      const p6 = c.preview(set(6), 0); if (wait) await p6; 
      await c.commit(set(6));
      const t6 = tris();
      const p10 = c.preview(set(10), 0); if (wait) await p10;
      await c.commit(set(10));
      await p6.catch(() => {}); await p10.catch(() => {});
      await new Promise((r) => setTimeout(r, 300));
      expect(t6, 'wait ' + wait).not.toBe(t10);
      expect(tris(), 'wait ' + wait).toBe(t10);
    }
  });

  it('a preview back to the committed value (R10 -> preview 6 -> preview 10) shows R10 again', async () => {
    const store = createStore();
    let last: unknown = null;
    const view: ViewSink = { setBody(b) { last = b; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(wheel as unknown as PartDoc);
    const tris = (): number => ((last as { mesh?: { positions?: ArrayLike<number> } } | null)?.mesh?.positions?.length ?? 0) / 9;
    const set = (v: number) => [{ op: 'set', id: 'F8', path: 'radius', value: v }] as never;
    const t10 = tris();
    await c.preview(set(6), 0);
    expect(tris()).not.toBe(t10);
    const r = await c.preview(set(10), 0);
    expect(r.ok).toBe(true);
    expect(tris()).toBe(t10);
  });
  it('a preview the kernel refuses (R10 -> preview 6 -> preview 5000) shows the committed R10, not R6', async () => {
    const store = createStore();
    let last: unknown = null;
    const view: ViewSink = { setBody(b) { last = b; }, setHighlight() {}, setSketchEdit() {} };
    const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
    const c = new Controller({ store, view, kernel });
    await c.load(wheel as unknown as PartDoc);
    const tris = (): number => ((last as { mesh?: { positions?: ArrayLike<number> } } | null)?.mesh?.positions?.length ?? 0) / 9;
    const set = (v: number) => [{ op: 'set', id: 'F8', path: 'radius', value: v }] as never;
    const t10 = tris();
    await c.preview(set(6), 0);
    expect(tris()).not.toBe(t10);
    const r = await c.preview(set(5000), 0);
    expect(r.ok).toBe(false);
    expect(tris()).toBe(t10);
  });
});
