// What a sketch keeps through Save and Open: every constraint and dimension kind the sketcher creates, with the extras a constraint carries,
// goes into the file and comes out of it unchanged, and opening and closing a sketch rewrites nothing the user did not change.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { FileManager } from './files/fileManager';
import { writeAutosave, readAutosave } from './files/autosave';
import { exportCkpart } from './exportFiles';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const P = (id: string, x: number, y: number, fixed = false) => ({ id, x, y, ...(fixed ? { fixed: true } : {}) });
const K = (id: string, type: string, refs: string[], more: Record<string, unknown> = {}) => ({ id, type, refs, ...more });

/** A sketch that uses every kind: lines (one a construction line on the axis), a circle, an arc, an ellipse, a point, a spline; and a constraint of each kind,
 *  with the extras a constraint carries (driven, expr, suppressed). */
export const everything = () => ({
  type: 'sketch', id: 'F1', name: 'All kinds', plane: { kind: 'std', id: 'front' },
  points: [
    P('O', 0, 0, true), P('A', 0, 0), P('B', 40, 0), P('C', 40, 30), P('D', 0, 30), P('E', 60, 10), P('F', 80, 10), P('G', 70, 40),
    P('H', 100, 0), P('I', 120, 0), P('J', 110, 10), P('K', 100, 50), P('L', 110, 50), P('M', 20, 15), P('N', 25, 12), P('Q', 5, 5), P('R', 5, 20),
    P('S1', 140, 0), P('S2', 150, 10), P('S3', 160, 0),
  ],
  entities: [
    { id: 'l1', type: 'line', p1: 'A', p2: 'B' }, { id: 'l2', type: 'line', p1: 'B', p2: 'C' }, { id: 'l3', type: 'line', p1: 'C', p2: 'D' }, { id: 'l4', type: 'line', p1: 'D', p2: 'A' },
    { id: 'ax', type: 'line', p1: 'O', p2: 'B', construction: true },
    { id: 'c1', type: 'circle', c: 'M', r: 6 }, { id: 'c2', type: 'circle', c: 'M', r: 9 },
    { id: 'a1', type: 'arc', c: 'J', p1: 'H', p2: 'I' },
    { id: 'e1', type: 'ellipse', c: 'E', p: 'F', r: 4 },
    { id: 'pt', type: 'point', p: 'N' },
    { id: 'l5', type: 'line', p1: 'K', p2: 'L' }, { id: 'l6', type: 'line', p1: 'Q', p2: 'R' }, { id: 'l7', type: 'line', p1: 'E', p2: 'G' },
    { id: 's1', type: 'spline', pts: ['S1', 'S2', 'S3'] },
  ],
  constraints: [
    K('k01', 'horizontal', ['l1']), K('k02', 'vertical', ['l2']), K('k03', 'coincident', ['A', 'O']), K('k04', 'parallel', ['l1', 'l3']),
    K('k05', 'perpendicular', ['l1', 'l2']), K('k06', 'tangent', ['a1', 'l7']), K('k07', 'equal', ['l1', 'l3']), K('k08', 'collinear', ['l1', 'ax']),
    K('k09', 'symmetric', ['Q', 'R', 'l5']), K('k10', 'midpoint', ['N', 'l1']), K('k11', 'fix', ['G'], { value: [70, 40] }), K('k12', 'pointOnLine', ['N', 'l1']),
    K('k13', 'pointOnCircle', ['N', 'c2']), K('k14', 'concentric', ['c1', 'c2']),
    K('d01', 'distance', ['A', 'B'], { value: 40 }), K('d02', 'hdist', ['A', 'B'], { value: 40 }), K('d03', 'vdist', ['B', 'C'], { value: 30 }),
    K('d04', 'pldist', ['M', 'l1'], { value: 15 }), K('d05', 'radius', ['c1'], { value: 6 }), K('d06', 'diameter', ['c2'], { value: 18 }),
    K('d07', 'angle', ['l1', 'l7'], { value: 25 }), K('d08', 'angle', ['l7', 'ax'], { value: 12.5, extra: { quad: 2 } }), K('d09', 'arclength', ['a1'], { value: 31.4 }),
    K('d10', 'raddiff', ['c1', 'c2'], { value: 3 }),
    K('r01', 'distance', ['C', 'D'], { value: 40, driven: true }), K('r02', 'radius', ['c1'], { value: 6, driven: true }),
    K('x01', 'distance', ['A', 'D'], { value: 30, expr: 'height' }), K('x02', 'horizontal', ['l5'], { suppressed: true }),
  ],
});

const doc = (f: Record<string, unknown> = everything()): PartDoc => ({ ...emptyPart('Kinds'), seq: 2, variables: [{ name: 'height', expr: '30' }], features: [f] }) as unknown as PartDoc;

const fresh = () => {
  const store = createStore();
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(x) { const s = await Session.open(x); sessions.push(s); return s; } };
  return new Controller({ store, view, kernel });
};
/** The Save of the app: the FileManager writes the document as text through a platform; Open reads the text back. */
async function saveText(d: PartDoc): Promise<string> {
  let text = '';
  const fm = new FileManager({ saveFile: async (_n, data) => { text = String(data); }, canOverwrite: () => false }, null);
  const r = await fm.save(d, { saveAs: true, fileName: 'kinds.ckpart' });
  expect(r.ok).toBe(true);
  return text;
}
const sketchOf = (d: PartDoc | null) => (d!.features[0] as unknown as Record<string, unknown>);

describe('a sketch through Save and Open', { skip: !process.env.CK_WASM }, () => {
  it('every constraint, dimension and extra comes out of the file as it went in; saving the reopened file gives the same bytes', async () => {
    const original = everything();
    const a = fresh();
    await a.load(doc());
    const kept = sketchOf(a.document());
    expect(kept.constraints).toEqual(original.constraints);   // the session keeps what it was given
    expect(kept.entities).toEqual(original.entities);
    expect(kept.points).toEqual(original.points);
    const t1 = await saveText(a.document()!);
    const parsed = JSON.parse(t1) as PartDoc;
    expect(sketchOf(parsed)).toEqual(original);
    const b = fresh();
    await b.load(parsed);
    expect(sketchOf(b.document())).toEqual(original);
    const t2 = await saveText(b.document()!);
    expect(t2).toBe(t1);   // a second save of the reopened file is the same bytes
  });

  it('the autosave copy and Export .ckpart carry the same sketch', async () => {
    const a = fresh();
    await a.load(doc());
    const d = a.document()!;
    const store = new Map<string, string>();
    const kv = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); }, length: 0, key: () => null };
    expect(writeAutosave(kv as never, 'Kinds', d)).toBe('saved');
    expect(sketchOf((readAutosave(kv as never)!.doc) as PartDoc)).toEqual(everything());
    const ex = exportCkpart(JSON.stringify(d), 'Kinds');
    expect(sketchOf(JSON.parse(ex.file!.data as string) as PartDoc)).toEqual(everything());
  });

  it('opening a sketch and closing it with no change leaves the file as it was (no history step, the stored coordinates and constraints untouched)', async () => {
    const a = fresh();
    await a.load(doc());
    const before = JSON.stringify(a.document());
    const shown = await a.beginSketch('F1');
    expect(shown).not.toBeNull();
    const r = await a.commitSketch();
    expect(r && (r as { record?: unknown }).record).toBeNull();
    expect(JSON.stringify(a.document())).toBe(before);
  });

  it('a sketch edited in one place keeps every other constraint and its extras; the solver agrees before and after Save', async () => {
    const a = fresh();
    await a.load(doc());
    await a.beginSketch('F1');
    const draft = a.sketchDraft()!;
    const edited = { ...draft, constraints: draft.constraints.map((c) => (c.id === 'd01' ? { ...c, value: 42 } : c)) };
    await a.updateSketch(edited, 0);
    await a.commitSketch();
    const saved = JSON.parse(await saveText(a.document()!)) as PartDoc;
    const kinds = (d: PartDoc) => (sketchOf(d).constraints as Array<Record<string, unknown>>).map((c) => { const { value: _v, ...rest } = c; return rest; });
    expect(kinds(saved)).toEqual(kinds(doc()));
    const dv = (sketchOf(saved).constraints as Array<{ id: string; value?: number }>).find((c) => c.id === 'd01')!.value;
    expect(dv).toBe(42);
    await a.beginSketch('F1');
    const da = a.sketchStatus()?.dof;
    await a.cancelSketch();
    const b = fresh();
    await b.load(saved);
    await b.beginSketch('F1');
    expect(b.sketchStatus()?.dof).toBe(da);
    const pa = sketchOf(a.document()).points as Array<{ id: string; x: number; y: number }>;
    const pb = sketchOf(b.document()).points as Array<{ id: string; x: number; y: number }>;
    expect(pb).toEqual(pa);
  });

  it('a constraint kind or entity type this build does not know is kept through load and save, not removed', async () => {
    const f = everything() as unknown as { constraints: unknown[]; entities: unknown[] };
    f.constraints.push(K('z01', 'futureKind', ['A', 'B'], { value: 7, note: 'x' }));
    f.entities.push({ id: 'z02', type: 'futureShape', p1: 'A', extra: [1, 2] });
    const a = fresh();
    await a.load(doc(f as never));
    const saved = JSON.parse(await saveText(a.document()!)) as PartDoc;
    expect(sketchOf(saved).constraints).toEqual(f.constraints);
    expect(sketchOf(saved).entities).toEqual(f.entities);
  });

  it('a sketch whose stored coordinates are not what its constraints give opens on the solved shape, and closing it unchanged rewrites nothing', async () => {
    const stale = { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
      points: [P('A', 0, 0, true), P('B', 7, 0), P('C', 10, 71.79), P('D', 0, 71.79)],
      entities: [{ id: 'b', type: 'line', p1: 'A', p2: 'B' }, { id: 'r', type: 'line', p1: 'B', p2: 'C' }, { id: 't', type: 'line', p1: 'C', p2: 'D' }, { id: 'l', type: 'line', p1: 'D', p2: 'A' }],
      constraints: [K('k1', 'horizontal', ['b']), K('k2', 'horizontal', ['t']), K('k3', 'vertical', ['l']), K('k4', 'distance', ['C', 'D'], { value: 10 }), K('k5', 'distance', ['B', 'C'], { value: 27.25 })] };
    const a = fresh();
    await a.load(doc(stale as never));
    const before = JSON.stringify(a.document());
    await a.beginSketch('F1');
    const c = a.sketchDraft()!.points.find((p) => p.id === 'C')!;
    expect(Math.abs(c.y - 71.79)).toBeGreaterThan(1);   // the draft is the solved shape
    const r = await a.commitSketch();
    expect(r && (r as { record?: unknown }).record).toBeNull();
    expect(JSON.stringify(a.document())).toBe(before);
  });
});
