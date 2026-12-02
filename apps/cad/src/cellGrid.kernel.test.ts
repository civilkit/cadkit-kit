// Cell Grid against the real kernel (batch6 wasm and later): a honeycomb through a plate, the live cell count from the marker, a changed wall width redraws it,
// a refusal speaks plain words, undo removes it.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { newCellGrid } from './cellGrid';
import { fitPatch } from './cellGridFit';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function plate() {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store, view, kernel });
  await c.load(emptyPart('Plate') as unknown as PartDoc);
  await c.edit([
    { op: 'add', feature: { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 80, y: 0 }, { id: 'c', x: 80, y: 50 }, { id: 'd', x: 0, y: 50 }], entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] } },
    { op: 'add', feature: { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 4 } },
  ] as never);
  return c;
}

async function tube() {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store, view, kernel });
  await c.load(emptyPart('Holder') as unknown as PartDoc);
  await c.edit([
    { op: 'add', feature: { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'o', x: 0, y: 0, fixed: true }], entities: [{ type: 'circle', id: 'e1', c: 'o', r: 40 }, { type: 'circle', id: 'e2', c: 'o', r: 37 }], constraints: [] } },
    { op: 'add', feature: { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 90 } },
  ] as never);
  return c;
}

describe('cell grid round a cylinder wall', { skip: !process.env.CK_WASM }, () => {
  it('wraps a ring of vents round the tube: the marker says it is a ring, the volume drops, undo restores', async () => {
    const c = await tube();
    const names = [...((c.bodyFaces() as unknown as { faceIds: Iterable<string> }).faceIds)];
    const base = (await c.massProps() as { volume: number }).volume;
    const wall = names.find((n) => /^F2\.S\./.test(n))!;
    const r = await c.commit([{ op: 'add', feature: { ...newCellGrid(wall, 6), id: 'G', area: { height: 40, offset: [0, 0] }, rows: null, columns: null } }] as never).catch((e) => e);
    expect((r as { ok?: boolean }).ok, JSON.stringify(r).slice(0, 300)).toBe(true);
    const m = c.markerOf('G');
    expect(m?.cells as number).toBeGreaterThan(8);
    expect((await c.massProps() as { volume: number }).volume).toBeLessThan(base);
    await c.undo();
    expect((await c.massProps() as { volume: number }).volume).toBeCloseTo(base, 2);
  });
});

describe('cell grid Fit to the area against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('10 x 5 hexagons fitted to an 80 x 50 plate with a 2 mm rim build whole: 50 cells, none cut', async () => {
    const c = await plate();
    const base = (await c.massProps() as { volume: number }).volume;
    const eff = { ...newCellGrid('F2.C1', 6), id: 'G', margin: 2, rows: 5, columns: 10, area: { width: 80, height: 50, offset: [0, 0] } };
    const f = fitPatch(eff);
    expect('patch' in f).toBe(true);
    if (!('patch' in f)) return;
    const r = await c.commit([{ op: 'add', feature: { ...eff, ...f.patch } }] as never);
    expect(JSON.stringify(r)).not.toMatch(/cellGrid[A-Z]/);
    const m = c.markerOf('G');
    expect(m?.cells).toBe(50);
    expect(m?.columns).toBe(10);
    expect(m?.rows).toBe(5);
    expect((await c.massProps() as { volume: number }).volume).toBeLessThan(base);
  });
  it('a count the plate cannot hold is refused by the kernel the way the kit predicts', async () => {
    const c = await plate();
    const eff = { ...newCellGrid('F2.C1', 6), id: 'G', size: 6.6, web: 2.45, margin: 2, rows: 5, columns: 10, area: { width: 80, height: 50, offset: [0, 0] } };
    const r = await c.commit([{ op: 'add', feature: eff }] as never).catch((e) => e);
    expect(JSON.stringify(r)).toMatch(/cellGridOutsideFace/);
  });
});

describe('cell grid against the real kernel', { skip: !process.env.CK_WASM }, () => {
  it('cuts a honeycomb, reports the cell count, redraws with a wider wall, and undo removes it', async () => {
    const c = await plate();
    const vol = async () => (await c.massProps() as { volume: number }).volume;
    const base = await vol();
    const top = 'F2.C1';
    const g = { ...newCellGrid(top as string, 5), id: 'G' };
    const r = await c.commit([{ op: 'add', feature: g }] as never);
    expect(JSON.stringify(r)).not.toMatch(/cellGrid[A-Z]/);
    const m = c.markerOf('G');
    expect(m?.cells, 'the marker carries the count').toBe(24);
    const cut = await vol();
    expect(cut).toBeLessThan(base);
    const pitch0 = (c.markerOf('G')?.pitch as number[])[0];
    await c.commit([{ op: 'set', id: 'G', path: 'web', value: 3 }] as never);
    expect(c.markerOf('G')?.cells).toBe(24);
    expect((c.markerOf('G')?.pitch as number[])[0]).toBeGreaterThan(pitch0);   // a wider wall spreads the same cells apart
    await c.undo();
    await c.undo();
    expect(await vol()).toBeCloseTo(base, 3);
  });
  it('cells that overlap are refused with the kernel code the form turns into words', async () => {
    const c = await plate();
    const top = 'F2.C1';
    const r = await c.commit([{ op: 'add', feature: { ...newCellGrid(top as string, 5), id: 'G', web: 0, pitch: [3, 3] } }] as never).catch((e) => e);
    expect(JSON.stringify(r)).toMatch(/cellGridCellsOverlap|cellGridWebTooThin/);
  });
  it('keepPartial on a flat face: an area past the edge is refused as it is, and with the box on it trims the cells that cross the edge; the marker counts them; undo restores', async () => {
    const c = await plate();
    const vol = async () => (await c.massProps() as { volume: number }).volume;
    const base = await vol();
    // a 100 x 70 area on the 80 x 50 top: cells would fall outside
    const grid = { ...newCellGrid('F2.C1', 9), id: 'G', margin: 0, rows: null, columns: null, area: { width: 100, height: 70, offset: [0, 0] } };
    const refused = await c.commit([{ op: 'add', feature: grid }] as never).catch((e) => e);
    expect(JSON.stringify(refused)).toMatch(/cellGridOutsideFace/);
    const r = await c.commit([{ op: 'add', feature: { ...grid, keepPartial: true } }] as never);
    expect((r as { ok?: boolean }).ok, JSON.stringify(r).slice(0, 300)).toBe(true);
    const m = c.markerOf('G') as Record<string, unknown>;
    expect(m.partialCells as number, 'cells cut by the edge are counted').toBeGreaterThan(0);
    expect(typeof m.droppedSlivers).toBe('number');
    expect(m.cells as number).toBeGreaterThan(m.partialCells as number);
    expect(await vol()).toBeLessThan(base);
    await c.undo();
    expect(await vol()).toBeCloseTo(base, 3);
  });
  it('keepPartial on a cylinder wall is refused with the kernel words', async () => {
    const c = await tube();
    const names = [...((c.bodyFaces() as unknown as { faceIds: Iterable<string> }).faceIds)];
    const wall = names.find((n) => /^F2\.S\./.test(n))!;
    const r = await c.commit([{ op: 'add', feature: { ...newCellGrid(wall, 6), id: 'G', area: { height: 40, offset: [0, 0] }, rows: null, columns: null, keepPartial: true } }] as never).catch((e) => e);
    expect((r as { ok?: boolean }).ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/cylinder|keepPartial|invalidValue/);
  });
});
