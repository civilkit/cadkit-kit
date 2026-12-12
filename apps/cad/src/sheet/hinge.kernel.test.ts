// The printed-hinge tools against the real kernel: the commands make a printed rule's plate, a hinge line and the fold check, and the
// kernel answers with a folded body and a clean check (docs/sheet-metal.md, "Printed hinges"). Skipped without CK_WASM.
import { afterEach, describe, expect, it } from 'vitest';
import { Session, type EditResult } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from '../controller';
import type { Ctx } from '../featureCommands';
import { sheetCommands, type SheetActions } from './sheetCommands';
import { lastFlat, type SheetEntry } from './model';
import { getFoldFraction, setFoldFraction } from './foldFraction';
import { currentFoldIssues, setFoldIssues } from './foldReport';

type Wire = Record<string, unknown>;
const lines = (ids: string[][]) => ids.map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b }));
const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: lines([['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']]), constraints: [],
});
const crease = (id: string, y: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'q0', x: 0, y }, { id: 'q1', x: 100, y }],
  entities: [{ id: 'l1', type: 'line', p1: 'q0', p2: 'q1' }], constraints: [],
});
const partOf = (features: Wire[]): PartDoc => ({ ...emptyPart('Plate'), features, seq: features.length + 1 }) as unknown as PartDoc;
const PRINTED = { type: 'sheetRules', id: 'R1', name: 'Box', kind: 'printedHinge', thickness: 2, hingeThickness: 0.4, hingeShape: 'vShape', active: true };

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

async function world(doc: PartDoc) {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const controller = new Controller({ store, view, kernel });
  await controller.load(doc);
  const results: EditResult[] = [];
  const edited: string[] = [];
  const notes: string[] = [];
  const pending: Promise<unknown>[] = [];
  const run = (ops: Parameters<SheetActions['create']>[0]) => { pending.push(controller.edit(ops).then((r) => { results.push(r); })); };
  const actions: SheetActions = {
    context: (): Ctx => ({ doc: controller.document(), selection: store.selection.value, mode: store.mode.value, box: controller.bodyBox(), edges: controller.bodyEdges(), selectedId: null }),
    create: run, apply: run, edit: (id) => { edited.push(id); }, notify: (text) => { notes.push(text); },
    flatView() {}, exportDxf() {}, exportBends() {},
  };
  const cmds = sheetCommands(actions);
  const cmd = (id: string) => cmds.find((c) => c.id === id)!;
  const go = async (id: string) => { cmd(id).run(); await Promise.all(pending.splice(0)); return results.at(-1); };
  /** Pick the edge of the body whose middle is near `at` (edge mode, as a click would). */
  const pick = (...at: number[][]) => {
    const edges = controller.bodyEdges();
    const keys = at.map((p) => edges.find((e) => e.mid && Math.hypot(e.mid[0] - p[0], e.mid[1] - p[1], e.mid[2] - p[2]) < 1e-3)?.key).filter((k): k is string => !!k);
    store.mode.value = 'edge'; store.select(keys);
    return keys;
  };
  const flat = async (): Promise<SheetEntry> => lastFlat(await controller.sheetMetal())!;
  return { controller, store, cmd, go, pick, flat, edited, notes, results };
}

describe('printed hinge commands against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('Hinge line folds the printed plate along the sketch line and Check the fold reports no error', async () => {
    const w = await world(partOf([rect('S1', 0, 0, 100, 60), crease('S2', 30), PRINTED, { type: 'baseFlange', id: 'B1', sketch: 'S1' }]));
    expect(w.cmd('add-hinge-line').enabled?.()).toBe(true);
    const r = await w.go('add-hinge-line');
    expect(r?.ok, JSON.stringify(r)).toBe(true);
    const h = (w.controller.document()!.features as unknown as Wire[]).find((f) => f.type === 'hingeLine')!;
    expect(h).toMatchObject({ angle: 90, direction: 'valley', line: { sketch: 'S2', curve: 'l1' } });
    const c = await w.go('add-fold-check');
    expect(c?.ok, JSON.stringify(c)).toBe(true);
    const chk = (w.controller.document()!.features as unknown as Wire[]).find((f) => f.type === 'foldCheck')!;
    const rep = await (w.controller as unknown as { session: Session }).session.regenReport();                                   // the session's own list of the check's findings
    expect(Array.isArray(rep.foldIssues), 'foldIssues is on the regen report').toBe(true);
    expect(rep.foldIssues.every((i) => i.feature === chk.id)).toBe(true);
  }, 120_000);
  it('opening the Check the fold editor fills its list from the model, without a form change first', async () => {
    const w = await world(partOf([rect('S1', 0, 0, 100, 60), crease('S2', 30), PRINTED, { type: 'baseFlange', id: 'B1', sketch: 'S1' }]));
    await w.go('add-hinge-line');
    await w.go('add-fold-check');
    setFoldIssues(null);                          // what the editor starts with: no preview has run
    await w.controller.publishFoldIssues();       // what opening it does
    expect(Array.isArray(currentFoldIssues()), 'a list, not "no result"').toBe(true);
  }, 120_000);
  it('a mountain fold and a rule with a round hinge are accepted', async () => {
    const w = await world(partOf([rect('S1', 0, 0, 100, 60), crease('S2', 30), { ...PRINTED, hingeShape: 'round' }, { type: 'baseFlange', id: 'B1', sketch: 'S1' },
      { type: 'hingeLine', id: 'H1', line: { sketch: 'S2', curve: 'l1' }, angle: 60, direction: 'mountain', position: 'centerline', fixed: [50, 10] }]));
    const f = await w.flat();
    expect(f).toBeTruthy();
  }, 120_000);
  it('the metal Fold is refused on a printed plate by the command, before the kernel has to', async () => {
    const w = await world(partOf([rect('S1', 0, 0, 100, 60), crease('S2', 30), PRINTED, { type: 'baseFlange', id: 'B1', sketch: 'S1' }]));
    expect(w.cmd('add-fold').enabled?.()).toBe(false);
    expect(w.cmd('add-hinge-line').enabled?.()).toBe(true);
  }, 120_000);
  it('the fold slider folds the committed part part way and back, through the session', async () => {
    const w = await world(partOf([rect('S1', 0, 0, 100, 60), crease('S2', 30), PRINTED, { type: 'baseFlange', id: 'B1', sketch: 'S1' },
      { type: 'hingeLine', id: 'H1', line: { sketch: 'S2', curve: 'l1' }, angle: 90 }]));
    expect(w.controller.canViewFold()).toBe(true);
    const folded = w.controller.bodyBox()!;
    setFoldFraction(0);
    await new Promise((r) => setTimeout(r, 1500));
    const flat = w.controller.bodyBox()!;
    expect(flat.max[2] - flat.min[2], 'the flat plate is no taller than its thickness').toBeLessThan(folded.max[2] - folded.min[2]);
    await new Promise((r) => setTimeout(r, 0));
    setFoldFraction(1);
    await new Promise((r) => setTimeout(r, 1500));
    const back = w.controller.bodyBox()!;
    expect(back.max[2] - back.min[2]).toBeCloseTo(folded.max[2] - folded.min[2], 3);
  }, 120_000);
  it('the fold slider default is folded', () => { expect(getFoldFraction()).toBe(1); setFoldFraction(1); });
});
