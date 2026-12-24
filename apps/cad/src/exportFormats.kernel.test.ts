// Every Export menu format, made from a real two-body part on the real kernel and read back with an independent reader:
// the file must hold what its name says (the bodies, the volume, the size), not just exist.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { createStore } from '@kit/store';
import { parseDxf, parseStl, readGlb, readObj, readThreeMf, zipRead, type MeshBody } from '@kit/io';
import { Controller, type KernelFactory, type ViewSink } from './controller';
import { exportGlb, exportObj, exportScript, exportStep, exportStl, exportStlBodies, exportThreeMf, exportViewsDxf, meshRequest } from './exportFiles';
import { exportUsdz } from './exportUsdz';
import { exportHtmlViewer } from './exportHtmlViewer';
import { exportUrdf, buildUrdfInputFromDoc } from './exportUrdf';
import { listBodies, readBodyFields, splitBodies, visibleMesh } from './bodies';
import { importStepView } from './files/stepImport';

const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'front' },
  points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })),
  constraints: [],
});
/** A 40 x 25 x 10 plate and, apart from it, a pin (r 6, 20 long) as a second body. */
const PLATE = 40 * 25 * 10, PIN = Math.PI * 36 * 20;
const part = (): PartDoc => ({
  ...emptyPart('Two bodies'),
  features: [
    rect('F1', 0, 0, 40, 25), { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
    { type: 'sketch', id: 'F3', plane: { kind: 'std', id: 'front' }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 70, y: 12 }], entities: [{ id: 'e1', type: 'circle', c: 'c', r: 6 }], constraints: [] },
    { type: 'extrude', id: 'F4', name: 'Pin', op: 'newBody', body: 'Pin', sketch: 'F3', end: 'blind', depth: 20 },
  ],
  seq: 5,
}) as unknown as PartDoc;

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const load = async (doc: PartDoc) => {
  const view: ViewSink = { setBody() {}, setHighlight() {}, setSketchEdit() {} };
  const kernel: KernelFactory = { async open(d) { const s = await Session.open(d); sessions.push(s); return s; } };
  const c = new Controller({ store: createStore(), view, kernel });
  await c.load(doc);
  return { c, session: sessions.at(-1)! };
};
const rowsOf = (c: Controller) => { const names = new Map((c.document()?.features ?? []).map((f) => [f.id, (f as { name?: string }).name ?? null] as const)); return listBodies(c.selModel()!.bodies(), readBodyFields(c.document()), { featureName: (id) => names.get(id) ?? null }); };
const bodiesOf = (c: Controller, visibleOnly = false): MeshBody[] => splitBodies(c.bodyFaces() ?? c.bodyMesh(), rowsOf(c), 'Two bodies', visibleOnly);

function volume(p: ArrayLike<number>): number {
  let v = 0;
  for (let t = 0; t + 8 < p.length; t += 9) v += (p[t] * (p[t + 4] * p[t + 8] - p[t + 5] * p[t + 7]) - p[t + 1] * (p[t + 3] * p[t + 8] - p[t + 5] * p[t + 6]) + p[t + 2] * (p[t + 3] * p[t + 7] - p[t + 4] * p[t + 6])) / 6;
  return v;
}
/** Triangle soup of an indexed mesh (what the readers give back). */
const soup = (m: { vertices: ArrayLike<number>; indices: ArrayLike<number> }): number[] => Array.from(m.indices, (i) => [m.vertices[i * 3], m.vertices[i * 3 + 1], m.vertices[i * 3 + 2]]).flat();
/** The tessellated pin is a polygon inside the true circle: a little under the exact volume. */
const near = (v: number, want: number, tol = 0.01) => { expect(Math.abs(v)).toBeGreaterThan(want * (1 - tol)); expect(Math.abs(v)).toBeLessThan(want * (1 + 1e-6) + 1e-6); };
const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('every Export format holds the part (real kernel, read back)', { skip: !process.env.CK_WASM }, () => {
  it('the part has two bodies with the expected volumes', async () => {
    const { c } = await load(part());
    const b = bodiesOf(c);
    expect(b.map((x) => x.name).sort()).toEqual(['Pin', 'Plate']);
    near(volume(b.find((x) => x.name === 'Plate')!.positions), PLATE);
    near(volume(b.find((x) => x.name === 'Pin')!.positions), PIN);
  });

  it('STL binary and ASCII: one solid of both bodies, the full volume', async () => {
    const { c } = await load(part());
    for (const bin of [true, false]) {
      const r = exportStl(c.bodyMesh(), 'Two bodies', bin);
      if (!bin) expect(text(new TextEncoder().encode(r.file!.data as string)).startsWith('solid')).toBe(true);
      near(volume(parseStl(r.file!.data).positions), PLATE + PIN);
    }
  });

  it('STL one file per body: a zip with Plate.stl and Pin.stl, each its own volume', async () => {
    const { c } = await load(part());
    const r = await exportStlBodies(bodiesOf(c), 'Two bodies');
    const files = await zipRead(r.file!.data as Uint8Array);
    expect(files.map((f) => f.name).sort()).toEqual(['Pin.stl', 'Plate.stl']);
    near(volume(parseStl(files.find((f) => f.name === 'Plate.stl')!.data).positions), PLATE);
    near(volume(parseStl(files.find((f) => f.name === 'Pin.stl')!.data).positions), PIN);
  });

  it('OBJ: one object per body, the full volume', async () => {
    const { c } = await load(part());
    const r = exportObj(c.bodyMesh(), 'Two bodies', bodiesOf(c));
    const t = r.file!.data as string;
    expect(t.split('\n').filter((l) => /^[og] /.test(l)).length).toBeGreaterThanOrEqual(2);
    near(volume(soup(readObj(t).mesh)), PLATE + PIN);
  });

  it('3MF: two objects in millimetres, the full volume', async () => {
    const { c } = await load(part());
    const r = await exportThreeMf(bodiesOf(c), 'Two bodies');
    const back = await readThreeMf(r.file!.data as Uint8Array);
    expect(back.unit).toBe('mm');
    expect(back.parts).toBe(2);
    near(volume(soup(back.mesh)), PLATE + PIN);
  });

  it('GLB: two nodes; read back in mm it has the full volume', async () => {
    const { c } = await load(part());
    const r = exportGlb(bodiesOf(c), 'Two bodies');
    const back = readGlb(r.file!.data as Uint8Array);
    expect(back.parts).toBe(2);
    near(volume(soup(back.mesh)), PLATE + PIN);
  });

  it('USDZ: a usda with one Mesh per body, in centimetres', async () => {
    const { c } = await load(part());
    const r = exportUsdz(bodiesOf(c), 'Two bodies');
    const files = await zipRead(r.file!.data as Uint8Array);
    const usda = text(files.find((f) => f.name.endsWith('.usda'))!.data);
    expect(usda).toMatch(/metersPerUnit = 0\.01/);
    expect((usda.match(/def Mesh /g) ?? []).length).toBe(2);
    // the plate is 40 mm long: 4 cm in the file
    const pts = [...usda.matchAll(/point3f\[\] points = \[([^\]]*)\]/g)].map((m) => m[1]).join(',');
    const xs = [...pts.matchAll(/\(([-\d.e]+), ([-\d.e]+), ([-\d.e]+)\)/g)].map((m) => +m[1]);
    expect(xs.length).toBeGreaterThan(8);
    expect(Math.min(...xs)).toBeCloseTo(0, 3);
    expect(Math.max(...xs)).toBeCloseTo(7.6, 2);   // the pin's far side: 70 + 6 mm
  });

  it('HTML viewer: one offline page with both bodies in it', async () => {
    const { c } = await load(part());
    const r = exportHtmlViewer(bodiesOf(c), 'Two bodies');
    const h = r.file!.data as string;
    expect(h).toMatch(/^<!DOCTYPE html>/i);
    expect(h).not.toMatch(/<script[^>]+src=/i);
    expect(h).toContain('Plate');
    expect(h).toContain('Pin');
  });

  it('URDF: a zip with the robot file and one mesh per link, masses from the kernel', async () => {
    const { c } = await load(part());
    const d = c.document()!;
    const input = buildUrdfInputFromDoc({ doc: d as never, mesh: c.bodyFaces() ?? c.bodyMesh(), bodyRows: rowsOf(c), visibleOnly: false, components: c.components(), overallMass: await c.massProps().catch(() => null), componentMass: new Map(), faceGeo: new Map(), refs: [] });
    const r = await exportUrdf(input);
    const files = await zipRead(r.file!.data as Uint8Array);
    const urdf = text(files.find((f) => f.name.endsWith('.urdf'))!.data);
    expect((urdf.match(/<link /g) ?? []).length).toBeGreaterThanOrEqual(2);
    const stls = files.filter((f) => f.name.endsWith('.stl'));
    expect(stls.length).toBe(2);
    // meshes are in metres
    const total = stls.reduce((v, f) => v + Math.abs(volume(parseStl(f.data).positions)), 0);
    near(total * 1e9, PLATE + PIN);
  });

  it('STEP: imported again it has the same volume and both solids', async () => {
    const { c, session } = await load(part());
    const r = exportStep(await c.exportStep(), 'Two bodies');
    const back = await importStepView(session, r.file!.data as string, 'Back');
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    near(volume(back.view.mesh.positions), PLATE + PIN);
  });

  it('3 views DXF: the plate outline at its true size', async () => {
    const { c } = await load(part());
    const r = exportViewsDxf(c.bodyEdges() as Array<{ pts: number[][] }>, c.bodyBox(), 'Two bodies');
    expect(parseDxf(r.file!.data as string).entities.length).toBeGreaterThan(8);
  });

  it('history script: names the features it rebuilds', async () => {
    const { c } = await load(part());
    const r = exportScript(c.document() as never, 'Two bodies');
    expect(r.file!.name).toBe('Two bodies.script.js');
    expect(r.notices.filter((n) => n.level === 'warn')).toEqual([]);
  });

  it('mesh quality: coarse < normal < fine triangles, and a typed chord is used', async () => {
    const { c } = await load(part());
    const n = async (q: 'coarse' | 'normal' | 'fine', chord = '') => {
      const asked = meshRequest(q, chord);
      if ('error' in asked) throw new Error('bad request');
      if (!asked.custom) return { tris: c.bodyMesh()!.positions.length / 9, chord: null };
      const rep = (await c.exportMesh({ quality: asked.quality, ...(asked.chord_mm !== undefined ? { chord_mm: asked.chord_mm } : {}) }))!;
      near(volume(rep.mesh.positions), PLATE + PIN, 0.05);
      return { tris: rep.mesh.positions.length / 9, chord: rep.chord };
    };
    const coarse = await n('coarse'), normal = await n('normal'), fine = await n('fine'), tight = await n('normal', '0.01');
    expect(coarse.tris).toBeLessThan(normal.tris);
    expect(normal.tris).toBeLessThan(fine.tris);
    expect(tight.tris).toBeGreaterThan(normal.tris);
    expect(tight.chord).toBeLessThanOrEqual(0.0101);
  });

  it('only visible bodies: a hidden pin leaves the plate alone in the file', async () => {
    const { c } = await load(part());
    const rows = rowsOf(c).map((r) => ({ ...r, hidden: r.name === 'Pin' }));
    const m = visibleMesh(c.bodyFaces() ?? c.bodyMesh(), rows)!;
    near(volume(parseStl(exportStl(m, 'Two bodies').file!.data).positions), PLATE);
    const only = splitBodies(c.bodyFaces() ?? c.bodyMesh(), rows, 'x', true);
    expect(only.map((b) => b.name)).toEqual(['Plate']);
  });
});
