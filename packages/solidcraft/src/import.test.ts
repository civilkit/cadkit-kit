import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importSolidcraft, importSolidcraftDocument, noteKind, turnAbout, WHOLE_CUT_NOTE, type EdgeResolver, type FaceResolver } from './import';
import { loftWallDoc, revolveWallDoc } from './fixtures';

// Sample files are not part of this repository: they are read from the corpus folder next to the kit (cadkit/corpus/solidcraft, see its
// README) and the tests that need them are skipped when it is absent. Everything else here builds its documents in the test.
const CORPUS = join(process.cwd(), '..', 'corpus', 'solidcraft');
const have = existsSync(CORPUS);
const FILES: Record<string, string> = { 'slot-fillet-no-fillet': 'from-app/slot-fillet-no-fillet', 'sample-plate': 'from-app/Sample Plate' };
const fixture = (n: string) => new Uint8Array(readFileSync(join(CORPUS, `${FILES[n] ?? n}.solidcraft`)));

describe('slot file (sketch, extrude, box cut)', { skip: !have }, () => {
  it('converts every feature, closes the profile by merging coincident points, and flips the cut', async () => {
    const r = await importSolidcraft(fixture('slot-fillet-no-fillet'), 'slot');
    expect(r.refused).toBeUndefined();
    expect(r.rows.map((x) => `${x.type}:${x.status}`)).toEqual(['sketch:converted', 'extrude:converted', 'box:converted']);
    expect(r.geometryComplete).toBe(true);
    const f = r.part!.features as Array<Record<string, any>>;
    const sk = f.find((x) => x.type === 'sketch')!;
    // two lines and two arcs, five coincident pairs merged: origin + 8 distinct points would be 11 -> 4 corner points + 2 arc centres
    expect(sk.entities.map((e: any) => e.type)).toEqual(['line', 'arc', 'line', 'arc']);
    const used = new Set(sk.entities.flatMap((e: any) => [e.p1, e.p2]));
    expect(used.size).toBe(4);   // each arc/line end is shared with its neighbour
    expect(sk.plane).toEqual({ kind: 'std', id: 'right' });
    const ex = f.filter((x) => x.type === 'extrude');
    expect(ex[0]).toMatchObject({ op: 'add', end: 'blind', depth: 14 });
    expect(ex[0].flip).toBeUndefined();
    expect(ex[1]).toMatchObject({ op: 'cut', depth: 20, flip: true });   // a cut goes against the plane normal; the box cuts upwards
  });
});

describe('sample plate (parameters, offset planes, a cut, a fillet)', { skip: !have }, () => {
  it('without the kernel the fillet is reported and kept as a placeholder', async () => {
    const r = await importSolidcraft(fixture('sample-plate'), 'plate');
    const fillet = r.rows.find((x) => x.type === 'fillet')!;
    expect(fillet.status).toBe('unsupported');
    expect(fillet.reason).toMatch(/kernel/);
    expect(r.geometryComplete).toBe(false);
    expect(r.summary).toMatchObject({ converted: 8, unsupported: 1 });
    const ph = (r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'importedUnsupported')!;
    expect(ph).toMatchObject({ suppressed: true, name: 'Fillet1' });
    expect(ph.original.radius).toBe('6 mm');
  });
  it('evaluates parameter expressions: depth "thickness" is 8, the bore depth "thickness + 14 mm" is 22 and goes down', async () => {
    const r = await importSolidcraft(fixture('sample-plate'), 'plate', { placeholders: false });
    const ex = (r.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'extrude');
    expect(ex.map((e) => [e.op, e.depth, !!e.flip])).toEqual([['add', '=thickness', false], ['cut', '=thickness', true], ['add', 14, false], ['cut', '=thickness+14', false]]);   // parameters stay live (4ddfbee): the depth is the expression; its value (8, 22) is checked against the kernel in import.kernel.test.ts
    // the boss and bore sketches sit on offset planes at 8 and 22
    const planes = (r.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'plane').map((p) => p.offset);
    expect(planes).toEqual([8, 22]);
  });
  it('a resolver supplies the fillet edges', async () => {
    let asked: unknown[] = [];
    const resolver: EdgeResolver = async (_part, points) => { asked = points; return points.map((p) => ({ faces: ['a', 'b'], at: p })); };
    const r = await importSolidcraft(fixture('sample-plate'), 'plate', { resolver });
    expect(r.geometryComplete).toBe(true);
    expect(asked).toHaveLength(4);
    const fl = (r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'fillet')!;
    expect(fl.radius).toBe(6);
    expect(fl.edges).toHaveLength(4);
  });
  it('a resolver that finds nothing leaves the fillet out with the reason', async () => {
    const r = await importSolidcraft(fixture('sample-plate'), 'plate', { resolver: async (_p, pts) => pts.map(() => null) });
    expect(r.rows.find((x) => x.type === 'fillet')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/not found/) });
  });
});

describe('what is refused or reported', () => {
  it('components become inserted parts placed by their occurrence transform (rows are the images of the axes, translation last); a joint is reported as skipped', async () => {
    const box = { id: 3, name: 'Box1', type: 'box', component: 1, corner: [0, 0, 0], length: '10', width: '10', height: '10', operation: 'new_body' };
    const r = await importSolidcraftDocument({
      format: 'solidcraft/30', units: 'mm', features: [box], components: [{ id: 1, name: 'Leaf', parent: 0 }],
      // turned 90 degrees about their X axis, then moved by (0, 29, 37)
      occurrences: [{ id: 2, component: 1, name: 'Leaf:1', grounded: false, transform: [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 29, 37, 1]] }],
      assembly: { joints: [{ id: 1, name: 'Hinge', kind: 'revolute' }] },
    }, 'asm');
    const ins = r.part!.features.find((f) => f.type === 'insertPart') as Record<string, any>;
    expect(ins.fixed).toBe(false);
    expect(ins.place).toEqual({ o: [0, 37, -29], x: [1, 0, 0], y: [0, 0, -1], z: [0, 1, 0] });
    expect(ins.part.features.some((f: any) => f.type === 'extrude' || f.type === 'box')).toBe(true);
    expect(r.rows.find((x) => x.name === 'Hinge')).toMatchObject({ status: 'skipped' });
    expect(r.geometryComplete).toBe(true);
  });
  it('an older file is the bare JSON document, with or without a byte order mark', async () => {
    const json = JSON.stringify({ format: 'solidcraft/1', units: 'mm', params: [], features: [] });
    for (const text of [json, '\n  ' + json, '\ufeff' + json]) {
      const r = await importSolidcraft(new TextEncoder().encode(text), 'old');
      expect(r.refused, JSON.stringify(text.slice(0, 6))).toBeUndefined();
      expect(r.part?.features).toEqual([]);
    }
    expect((await importSolidcraft(new TextEncoder().encode('{"format": '), 'old')).refused).toMatch(/not valid JSON/);
  });
  it('not a zip, no document, bad JSON, wrong format, wrong units', async () => {
    expect((await importSolidcraft(new Uint8Array([1, 2, 3]), 'x')).refused).toMatch(/not a SolidCraft file/);
    expect((await importSolidcraftDocument({ format: 'other/1', features: [] }, 'x')).refused).toMatch(/unknown document format/);
    expect((await importSolidcraftDocument({ format: 'solidcraft/30', units: 'in', features: [] }, 'x')).refused).toMatch(/only mm/);
    expect((await importSolidcraftDocument({ format: 'solidcraft/30' } as never, 'x')).refused).toMatch(/no feature list/);
    expect((await importSolidcraftDocument({ format: 'solidcraft/30', params: [{ name: 'a', expr: 'b' }], features: [] }, 'x')).refused).toMatch(/parameter/);
    // a parameter listed before the one it uses is fine; a cycle and an undefined name are still refused
    const ok = await importSolidcraftDocument({ format: 'solidcraft/30', params: [{ name: 'a', expr: 'b+1' }, { name: 'b', expr: '2' }], features: [] }, 'x');
    expect(ok.refused).toBeUndefined();
    expect((await importSolidcraftDocument({ format: 'solidcraft/30', params: [{ name: 'a', expr: 'b' }, { name: 'b', expr: 'a' }], features: [] }, 'x')).refused).toMatch(/parameter/);
  });
  const sketch = (id: number, extra: Record<string, unknown> = {}) => ({
    id, name: `S${id}`, type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' },
    sketch: { points: [{ id: 'origin', pos: [0, 0] }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [10, 0] }, { id: 'p3', pos: [10, 10] }, { id: 'p4', pos: [0, 10] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }],
      constraints: [{ id: 'k1', type: 'coincident', p: 0, q: 1 }, { id: 'k2', type: 'horizontal', l: 0 }, { id: 'k3', type: 'vertical', l: 1 }, { id: 'k4', type: 'length', l: 0, value: 10, param: 'd1' }], ...extra },
  });
  const extrude = (id: number, sk: number, over: Record<string, unknown> = {}) => ({ id, name: `E${id}`, type: 'extrude', suppressed: false, sketch: sk, profiles: { type: 'all' }, operation: 'new_body', extent: { convention: 'total_distance', direction: 'positive', distance: '5' }, ...over });
  const doc = (features: unknown[]) => ({ format: 'solidcraft/30', units: 'mm', params: [], features });

  it('Z-up to Y-up: a sketch on their ground plane XY is on our top plane, one on XZ is on front with the normal reversed, YZ is right', async () => {
    const on = (name: string) => ({ ...sketch(1), plane: { type: 'origin', name } });
    const planes: Record<string, unknown> = {};
    for (const n of ['XY', 'XZ', 'YZ']) planes[n] = (await importSolidcraftDocument(doc([on(n), extrude(2, 1)]), 'p')).part!.features;
    expect((planes.XY as any[])[0].plane).toEqual({ kind: 'std', id: 'top' });
    expect((planes.XZ as any[])[0].plane).toEqual({ kind: 'std', id: 'front' });
    expect((planes.YZ as any[])[0].plane).toEqual({ kind: 'std', id: 'right' });
    // XY: their positive extrude runs along our +Y (up), no flip. XZ: their normal is our -Z, so the same extrude is flipped.
    expect((planes.XY as any[])[1].flip).toBeUndefined();
    expect((planes.XZ as any[])[1].flip).toBe(true);
    // XZ mirrors the sketch plane (their y is our -y): points are mirrored and an arc runs the other way round
    const arc = { ...on('XZ'), sketch: { points: [{ id: 'origin', pos: [0, 0] }, { id: 'a', pos: [2, 0] }, { id: 'b', pos: [0, 2] }, { id: 'c', pos: [0, 0] }], curves: [{ id: 'a1', type: 'arc', a: 1, b: 2, c: 3 }], constraints: [] } };
    const sk = (await importSolidcraftDocument(doc([arc]), 'a')).part!.features[0] as Record<string, any>;
    expect(sk.points.find((p: any) => p.id === 'p2')).toMatchObject({ x: 0, y: -2 });
    // their arc runs counter-clockwise from (2, 0) to (0, 2); on the mirrored plane it starts at the mirror of its END, so the ends swap
    const at = (id: string) => { const q = sk.points.find((x: any) => x.id === id); return [q.x, q.y]; };
    expect([at(sk.entities[0].p1), at(sk.entities[0].p2)]).toEqual([[0, -2], [2, 0]]);
    // their YZ plane (x = +Y, y = +Z) is our right plane as it is: nothing swaps, so a horizontal stays horizontal
    const yz = { ...on('YZ'), sketch: { ...sketch(1).sketch, constraints: [{ id: 'k', type: 'horizontal', l: 0 }] } };
    expect((await importSolidcraftDocument(doc([yz]), 'y')).part!.features[0]).toMatchObject({ constraints: [{ type: 'horizontal' }] });
    // the plane that does swap: their XZ keeps x but reverses y (no swap either), so only a face plane turned a quarter does; see the face-plane tests
  });
  it('constraints: horizontal, vertical, length are carried; coincident merges; the origin point is the sketch origin', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1)]), 'sq');
    const sk = (r.part!.features as Array<Record<string, any>>)[0];
    expect(sk.constraints.map((k: any) => k.type)).toEqual(['horizontal', 'vertical', 'distance']);
    expect(sk.constraints[2]).toMatchObject({ value: 10 });
    expect(sk.entities[0].p1).toBe('O');   // p1 is coincident with the origin
    expect(r.summary.notes).toBe(0);
  });
  it('an unknown constraint is dropped with a note; the feature still converts', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1, { constraints: [{ id: 'k', type: 'tangent', p: 0, q: 1 }] }), extrude(2, 1)]), 'sq');
    expect(r.rows[0]).toMatchObject({ status: 'converted', notes: [expect.stringMatching(/tangent constraint dropped/)] });
    expect(r.summary).toMatchObject({ notes: 1, constraints: 1, wholeCuts: 0 });
  });
  it('a spline is carried: through its points (fit) or as the control polygon of a B-spline (control), sharing the ends with the line that closes it', async () => {
    const pts = [{ id: 'origin', pos: [0, 0] }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [10, 0] }, { id: 'p3', pos: [8, 5] }, { id: 'p4', pos: [2, 5] }];
    const withSpline = (spline: Record<string, unknown>) => sketch(1, { points: pts, curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 's1', type: 'spline', construction: false, pts: [2, 3, 4, 1], ...spline }], constraints: [] });
    const fit = await importSolidcraftDocument(doc([withSpline({ control: false }), extrude(2, 1)]), 'f');
    expect(fit.geometryComplete).toBe(true);
    expect((fit.part!.features[0] as Record<string, any>).entities[1]).toEqual({ id: 'e2', type: 'spline', pts: ['p2', 'p3', 'p4', 'p1'] });
    const cv = await importSolidcraftDocument(doc([withSpline({ control: true, degree: 3, closed: false }), extrude(2, 1)]), 'c');
    expect(cv.geometryComplete).toBe(true);
    expect((cv.part!.features[0] as Record<string, any>).entities[1]).toEqual({ id: 'e2', type: 'cvspline', pts: ['p2', 'p3', 'p4', 'p1'], degree: 3 });
    // a spline of one point cannot be drawn
    expect((await importSolidcraftDocument(doc([withSpline({ pts: [2] })]), 'x')).rows[0].reason).toMatch(/sketch curve "spline"/);
  });
  it('a cut with profiles "all" on a sketch that holds an outline around other shapes gets a note; a plain sketch or a join does not', async () => {
    const withCircle = sketch(2, { points: [{ id: 'origin', pos: [0, 0] }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [10, 0] }, { id: 'p3', pos: [10, 10] }, { id: 'p4', pos: [0, 10] }, { id: 'p5', pos: [5, 5] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }, { id: 'c1', type: 'circle', c: 5, r: 2 }] });
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1), withCircle, extrude(3, 2, { operation: 'cut' }), extrude(4, 2, { operation: 'join' }), sketch(5), extrude(6, 5, { operation: 'cut' })]), 'n');
    const note = (name: string) => r.rows.find((x) => x.name === name)?.notes ?? [];
    expect(note('E3')).toEqual([WHOLE_CUT_NOTE]);
    expect(noteKind(WHOLE_CUT_NOTE)).toBe('wholeCut');
    expect(r.summary).toMatchObject({ notes: 1, wholeCuts: 1, constraints: 0 });
    expect(note('E4')).toEqual([]);
    expect(note('E6')).toEqual([]);
  });
  it('a slot with its centre line drawn as construction is one region: a cut of all its profiles gets no whole-body note (the construction line bounds nothing)', async () => {
    // a stadium (line, arc, line, arc) with a construction line joining the arc centres, as the pocket and window cuts of a suspension file
    const slot = sketch(2, { points: [{ id: 'origin', pos: [0, 0] }, { id: 'p1', pos: [0, -2] }, { id: 'p2', pos: [10, -2] }, { id: 'p3', pos: [10, 2] }, { id: 'p4', pos: [0, 2] }, { id: 'c1', pos: [10, 0] }, { id: 'c2', pos: [0, 0] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'a1', type: 'arc', a: 2, b: 3, c: 5 }, { id: 'l2', type: 'line', a: 3, b: 4 }, { id: 'a2', type: 'arc', a: 4, b: 1, c: 6 }, { id: 'l3', type: 'line', a: 6, b: 5, construction: true }], constraints: [] });
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1), slot, extrude(3, 2, { operation: 'cut' })]), 'slot');
    expect(r.rows.find((x) => x.name === 'E3')?.notes ?? []).toEqual([]);
    expect(r.summary).toMatchObject({ notes: 0, wholeCuts: 0 });
    // the same line drawn as a real curve does split the slot, and the note is then still given
    const drawnSlot = { ...slot, sketch: { ...slot.sketch, curves: (slot.sketch.curves as any[]).map((c) => (c.id === 'l3' ? { ...c, construction: false } : c)) } };
    const r2 = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1), drawnSlot, extrude(3, 2, { operation: 'cut' })]), 'slot2');
    expect(r2.summary.wholeCuts).toBe(1);
  });
  it('the helix of a coil is hidden like the sketches and planes: the coil draws it', async () => {
    const r = await importSolidcraftDocument(doc([{ id: 1, name: 'Coil1', type: 'coil', suppressed: false, base: [0, 0, 0], axis: [0, 0, 1], operation: 'new_body', section: 'circular', diameter: '40', turns: '2', pitch: '8', section_size: '4' }]), 'c');
    expect(r.rows[0].status, JSON.stringify(r.rows)).toBe('converted');
    const f = r.part!.features as Array<Record<string, any>>;
    expect(f.filter((x) => x.type === 'helix').map((x) => x.visible)).toEqual([false]);
    expect(f.filter((x) => ['sketch', 'plane', 'helix', 'sketch3d'].includes(x.type)).every((x) => x.visible === false)).toBe(true);
  });
  it('a control-vertex spline used as a sweep path is sampled from its B-spline curve (clamped: ends on the end control points, the middle inside the polygon); a fit spline keeps its points', async () => {
    const pts = [{ id: 'origin', pos: [0, 0] }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [0, 15] }, { id: 'p3', pos: [30, 30] }, { id: 'p4', pos: [0, 45] }];
    const path = (spline: Record<string, unknown>) => sketch(1, { points: pts, curves: [{ id: 's1', type: 'spline', pts: [1, 2, 3, 4], ...spline }], constraints: [] });
    const imp = async (spline: Record<string, unknown>) => {
      const r = await importSolidcraftDocument(doc([path(spline)]), 'p');
      return { row: r.rows[0], s3: r.part!.features.find((f) => f.type === 'sketch3d') as Record<string, any> };
    };
    const fit = await imp({ control: false });
    expect(fit.s3.points).toHaveLength(4);
    expect(fit.s3.visible).toBe(false);   // a sweep path is drawn by its sweep, not on its own, like the sketches
    expect(fit.row.notes ?? []).toEqual([]);
    const cv = await imp({ control: true, degree: 3 });
    expect(cv.s3.entities[0].type).toBe('spline');
    expect(cv.s3.points.length).toBeGreaterThan(8);
    expect(cv.row.notes).toEqual([expect.stringMatching(/control-vertex spline path \(degree 3\)/)]);
    const P = cv.s3.points as Array<Record<string, number>>, first = P[0], last = P[P.length - 1];
    // clamped: the ends are the first and last control points (their y is our -z or +z: the sketch lies in their XY plane)
    expect([first.x, first.y, Math.abs(first.z)]).toEqual([0, 0, 0]);
    expect(Math.hypot(last.x, last.y, Math.abs(last.z) - 45)).toBeLessThan(1e-9);
    // the curve follows the polygon without reaching its corner: sideways offset (their x) peaks well below 30 but above 5
    const side = Math.max(...P.map((q) => Math.abs(q.x)));
    expect(side).toBeLessThan(30);
    expect(side).toBeGreaterThan(5);
    // a degree that needs more points than the sketch has is reported
    const tooHigh = await importSolidcraftDocument(doc([path({ control: true, degree: 5 })]), 'p');
    expect(tooHigh.rows[0].status).toBe('unsupported');
  });
  describe('imported geometry (a STEP body kept by a converter)', () => {
    const STEP = 'ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n';
    const sha = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (b) => b.toString(16).padStart(2, '0')).join('');
    const imp = (over: Record<string, unknown> = {}) => ({ id: 3, name: 'Original', type: 'import', suppressed: false, step: '', step_blob: 'blobs/x.step', ...over });
    const blob = async (p: string) => (p === 'blobs/x.step' ? new TextEncoder().encode(STEP) : null);
    it('becomes an importStep feature holding the STEP text, turned to Y up, with the sketches kept after it', async () => {
      const r = await importSolidcraftDocument(doc([imp(), sketch(4)]), 'x', { blob });
      expect(r.rows[0]).toMatchObject({ status: 'converted', notes: [expect.stringMatching(/STEP body stored in the file/)] });
      expect(r.rows[1].status).toBe('converted');
      const f = r.part!.features as Array<Record<string, any>>;
      const key = await sha(STEP);
      expect(f[0]).toMatchObject({ type: 'importStep', id: 'F1', blob: key });
      expect(f[1]).toMatchObject({ type: 'moveBody', bodies: [{ feature: 'F1' }], rotate: { axis: 'x', angle: -90 } });
      expect(f[2].type).toBe('sketch');
      expect(r.part!.blobs).toEqual({ [key]: STEP });
      expect(r.geometryComplete).toBe(true);
    });
    it('inline STEP text works without an archive; the same text twice is one blob', async () => {
      const r = await importSolidcraftDocument(doc([imp({ step: STEP, step_blob: undefined }), imp({ id: 9, step: STEP, step_blob: undefined, name: 'Again' })]), 'x');
      expect(Object.keys(r.part!.blobs!)).toHaveLength(1);
      expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted']);
      // two bodies: both are named, so what comes later can find them
      const f = (r.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'importStep');
      expect(f.map((x) => x.body)).toEqual(['Body1', 'Body2']);
    });
    it('without the data it is reported (not as "no feature") and kept as a placeholder; a suppressed one is skipped', async () => {
      const r = await importSolidcraftDocument(doc([imp(), sketch(4)]), 'x');
      expect(r.rows[0]).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/STEP data could not be read/) });
      expect(r.rows[0].reason).not.toMatch(/no feature/);
      expect(r.rows[1].status).toBe('converted');
      expect((r.part!.features as Array<Record<string, any>>)[0].type).toBe('importedUnsupported');
      expect(r.part!.blobs).toBeUndefined();
      const bad = await importSolidcraftDocument(doc([imp()]), 'x', { blob: async () => new TextEncoder().encode('not step') });
      expect(bad.rows[0].status).toBe('unsupported');
      expect((await importSolidcraftDocument(doc([imp({ suppressed: true })]), 'x')).rows[0].status).toBe('skipped');
    });
  });
  it('an unsupported sketch takes its extrude with it, and the numbering of the rest is intact', async () => {
    const bad = sketch(1); bad.sketch.curves[0] = { id: 'l1', type: 'conic', a: 1, b: 2 } as never;
    const r = await importSolidcraftDocument(doc([bad, extrude(2, 1), sketch(3), extrude(4, 3)]), 'x');
    expect(r.rows.map((x) => x.status)).toEqual(['unsupported', 'unsupported', 'converted', 'converted']);
    expect(r.rows[1].reason).toMatch(/depends on sketch 1/);
    const types = (r.part!.features as Array<Record<string, any>>).map((x) => x.type);
    expect(types).toEqual(['importedUnsupported', 'importedUnsupported', 'sketch', 'extrude']);
    const ids = (r.part!.features as Array<Record<string, any>>).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('a cut with nothing to cut, an unknown operation and a suppressed feature are reported', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1), sketch(3), extrude(4, 3, { operation: 'imprint' }), { ...sketch(5), suppressed: true }]), 'x');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'unsupported', 'skipped']);
    expect(r.rows[3].reason).toMatch(/operation "imprint"/);
    const first = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { operation: 'cut' })]), 'x');
    expect(first.rows[1].reason).toMatch(/nothing to cut/);
  });
  it('a name a rename freed (format 33) is skipped by the counter of unnamed bodies', async () => {
    const make = async (extra: object) => ((await importSolidcraftDocument({ ...doc([sketch(1), extrude(2, 1, { operation: 'new_body' }), sketch(3), extrude(4, 3, { operation: 'new_body' })]), ...extra }, 'x')).part!.features as Array<Record<string, any>>).filter((x) => x.op === 'newBody').map((x) => x.body);
    expect(await make({ reserved_body_names: ['Body2'] })).toEqual(['Body1', 'Body3']);
    expect(await make({})).toEqual(['Body1', 'Body2']);   // a file saved before format 33 has no such list and keeps the plain counter
  });
  it('a scale of a named body becomes a scale feature: their axes are turned into ours (their y is our z), `factors` wins over the dead `factor`', async () => {
    const r = await importSolidcraftDocument(doc([
      sketch(1), extrude(2, 1, { body_names: ['Shaft'] }),
      { id: 3, name: 'Scale1', type: 'scale', suppressed: false, bodies: ['Shaft'], factor: '1', factors: ['1', '1.5', '2'], origin: [10, 20, 30] },
      { id: 4, name: 'Scale2', type: 'scale', suppressed: false, bodies: ['Shaft'], factor: '2', origin: [0, 0, 0] },
      { id: 5, name: 'Same', type: 'scale', suppressed: false, bodies: ['Shaft'], factors: ['1', '1', '1'], origin: [0, 0, 0] },
      { id: 6, name: 'Nobody', type: 'scale', suppressed: false, bodies: ['Gone'], factor: '2', origin: [0, 0, 0] },
    ]), 'x');
    const f = r.part!.features as Array<Record<string, any>>;
    expect(f.find((x) => x.name === 'Scale1')).toMatchObject({ type: 'scale', bodies: [{ body: 'Shaft' }], factor: [1, 2, 1.5], at: [10, 30, -20] });
    expect(f.find((x) => x.name === 'Scale2')).toMatchObject({ type: 'scale', factor: 2, at: [0, 0, 0] });
    expect(f.find((x) => x.name === 'Same')).toBeUndefined();   // a factor of one changes nothing
    expect(r.rows.find((x) => x.name === 'Nobody')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/does not exist/) });
  });
  it('a component\'s move of a body transferred into it runs where the body was made (the transfer is not a copy), when both sit at the identity', async () => {
    const id4 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    const make = async (occ: number[][]) => importSolidcraftDocument({
      ...doc([
        sketch(1), extrude(2, 1, { body_names: ['A'] }),
        { id: 3, name: 'Transfer', type: 'body_transfer', suppressed: false, component: 5, from: 0, to: 5, bodies: ['A'], transform: id4 },
        { id: 4, name: 'Nudge', type: 'move', suppressed: false, component: 5, bodies: ['A'], translate: ['5', '0', '0'] },
      ]),
      components: [{ id: 5, name: 'Arm' }], occurrences: [{ id: 9, name: 'Arm1', component: 5, transform: occ }], assembly: { joints: [] },
    }, 'x');
    const r = await make(id4);
    expect(r.rows.find((x) => /Nudge/.test(x.name))).toMatchObject({ status: 'converted' });
    const f = r.part!.features as Array<Record<string, any>>;
    expect(f.find((x) => x.name === 'Nudge')).toMatchObject({ type: 'moveBody', bodies: [{ body: 'A' }], translate: [5, 0, 0] });
    const arm = f.find((x) => x.type === 'insertPart')!.part.features as Array<Record<string, any>>;
    expect(arm.some((x) => x.type === 'moveBody')).toBe(false);
    // a component placed away from the origin keeps the old behaviour: the move cannot be done in the part that has no such body
    const placed = await make([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [10, 0, 0, 1]]);
    expect(placed.rows.find((x) => /Nudge/.test(x.name))).toMatchObject({ status: 'unsupported' });
  });
  it('a centred box has its centre at `corner` on all three axes; a plain box its corner', async () => {
    const box = (centred?: boolean) => ({ id: 1, name: 'B', type: 'box', suppressed: false, corner: [10, 20, 30], length: '10', width: '4', height: '64', operation: 'new_body', ...(centred === undefined ? {} : { centred }) });
    const at = async (centred?: boolean) => {
      const f = (await importSolidcraftDocument(doc([box(centred)]), 'b')).part!.features as Array<Record<string, any>>;
      const sk = f.find((x) => x.type === 'sketch')!, pl = f.find((x) => x.type === 'plane');
      const xs = sk.points.filter((q: any) => q.id !== 'O').map((q: any) => q.x), ys = sk.points.filter((q: any) => q.id !== 'O').map((q: any) => q.y);
      return { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)], z0: pl?.offset, depth: f.find((x) => x.type === 'extrude')!.depth };
    };
    // in the sketch on our top plane: x and y are theirs; the plane sits at their z
    expect(await at(true)).toEqual({ x: [5, 15], y: [18, 22], z0: -2, depth: 64 });
    expect(await at(false)).toEqual({ x: [10, 20], y: [20, 24], z0: 30, depth: 64 });
    expect(await at()).toEqual(await at(false));
    expect((await importSolidcraftDocument(doc([{ ...box(), centred: 'xy' }]), 'b')).rows[0]).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/a box centred as "xy"/) });
  });
  it('a body transfer moves its bodies by its transform times the component\'s placement now (it keeps them in place when made; the component may move later)', async () => {
    const id4 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    const turn = (deg: number, t: number[]): number[][] => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [[c, s, 0, 0], [-s, c, 0, 0], [0, 0, 1, 0], [...t, 1]]; };
    const make = async (transform: number[][], occs: Array<number[][]>) => importSolidcraftDocument({
      ...doc([sketch(1), extrude(2, 1, { body_names: ['A'] }), { id: 3, name: 'Transfer', type: 'body_transfer', suppressed: false, component: 5, from: 0, to: 5, bodies: ['A'], transform }]),
      components: [{ id: 5, name: 'Arm' }], occurrences: occs.map((o, i) => ({ id: 9 + i, name: `Arm${i + 1}`, component: 5, transform: o })), assembly: { joints: [] },
    }, 'x');
    const moveOf = (r: Awaited<ReturnType<typeof make>>) => (r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'moveBody');
    // a quarter turn about their z and 10 along their x, component at the identity: a quarter turn about our y, then 10 along our x
    const moved = await make(turn(90, [10, 0, 0]), [id4]);
    expect(moved.rows.find((x) => x.name === 'Transfer')).toMatchObject({ status: 'converted', moved: 1 });
    expect(moved.summary.transferMoves).toBe(1);
    expect(moveOf(moved)).toMatchObject({ bodies: [{ body: 'A' }], rotate: { axis: [0, 1, 0], origin: [0, 0, 0], angle: 90 }, translate: [10, 0, 0] });
    expect(moveOf(moved)!.copy).toBeUndefined();
    // the transform undoes the placement the component has: the body does not move
    const undo = (m: number[][]) => { const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j][i])); const t = [0, 1, 2].map((j) => -(m[3][0] * R[0][j] + m[3][1] * R[1][j] + m[3][2] * R[2][j])); return [[...R[0], 0], [...R[1], 0], [...R[2], 0], [...t, 1]]; };
    const pose = turn(12, [-9.7, -30.5, -55.5]);
    const still = await make(undo(pose), [pose]);
    expect(still.rows.find((x) => x.name === 'Transfer')).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/stay where they were built/) });
    expect(moveOf(still)).toBeUndefined();
    // a move under 0.02 mm (solver noise in a posed assembly) is the identity: skipped, with the distance
    const noise = await make(id4, [[[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0.005, 0, 0, 1]]]);
    expect(noise.rows.find((x) => x.name === 'Transfer')).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/0\.005 mm, under 0\.02 mm/) });
    // a component placed twice: the body cannot be in both places, so the transfer is kept as a placeholder
    const twice = await make(turn(90, [10, 0, 0]), [id4, turn(0, [50, 0, 0])]);
    expect(twice.rows.find((x) => x.name === 'Transfer')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/placed more than once/) });
    expect((twice.part!.features as Array<Record<string, any>>).find((x) => x.name === 'Transfer')).toMatchObject({ type: 'importedUnsupported', suppressed: true });
  });
  it('several bodies: new bodies are named newBody lumps; a targeted cut, move, combine and remove refer to them by name', async () => {
    const r = await importSolidcraftDocument(doc([
      sketch(1), extrude(2, 1, { body_names: ['Block'] }),
      sketch(3), extrude(4, 3, { body_names: ['Peg'] }),
      sketch(5), extrude(6, 5, { operation: 'cut', targets: ['Block'] }),
      { id: 7, name: 'Move1', type: 'move', suppressed: false, bodies: ['Peg'], translate: ['30', '0', '0'], copy: true, body_names: ['Peg2'] },
      { id: 8, name: 'Turn', type: 'move', suppressed: false, bodies: ['Peg2'], translate: ['0', '40', '0'], rotate_axis: [0, 0, 1], angle: '90 deg' },
      { id: 9, name: 'Combine1', type: 'combine', suppressed: false, target: 'Block', tools: ['Peg'], operation: 'join', keep_tools: false },
      { id: 10, name: 'Remove1', type: 'remove', suppressed: false, bodies: ['Peg2'] },
    ]), 'x');
    expect(r.rows.filter((x) => x.status !== 'converted'), JSON.stringify(r.rows)).toEqual([]);
    const f = r.part!.features as Array<Record<string, any>>;
    const solids = f.filter((x) => x.type === 'extrude');
    expect(solids.map((x) => [x.op, x.body])).toEqual([['newBody', 'Block'], ['newBody', 'Peg'], ['newBody', '__tool6']]);
    expect(f.find((x) => x.type === 'combine' && x.tools?.[0]?.body === '__tool6')).toMatchObject({ op: 'cut', target: { body: 'Block' }, tools: [{ body: '__tool6' }], keepTools: false });
    expect(f.find((x) => x.name === 'Move1')).toMatchObject({ type: 'moveBody', bodies: [{ body: 'Peg' }], copy: true, body: 'Peg2', translate: [30, 0, 0] });
    // their z is our y; a turn about their z is a turn about our y, then the translation (0, 40, 0) is (0, 0, -40)
    expect(f.find((x) => x.name === 'Turn')).toMatchObject({ rotate: { axis: [0, 1, 0], angle: 90 }, translate: [0, 0, -40] });
    expect(f.find((x) => x.name === 'Combine1')).toMatchObject({ type: 'combine', op: 'union', target: { body: 'Block' }, tools: [{ body: 'Peg' }], keepTools: false });
    expect(f.find((x) => x.name === 'Remove1')).toMatchObject({ type: 'deleteBody', mode: 'delete', bodies: [{ body: 'Peg2' }] });
  });
  it('a circular pattern of a body about an axis that is not through the origin makes rotated copies', async () => {
    const r = await importSolidcraftDocument(doc([
      sketch(1), extrude(2, 1, { body_names: ['Block'] }), sketch(3), extrude(4, 3, { body_names: ['Peg'] }),
      { id: 5, name: 'Ring', type: 'pattern', suppressed: false, bodies: ['Peg'], features: [], pattern: { type: 'circular', axis: [0, 0, 1], origin: [10, 0, 0], count: '4', angle: '360 deg' } },
    ]), 'x');
    expect(r.rows.map((x) => x.status), JSON.stringify(r.rows)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    const moves = (r.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'moveBody');
    expect(moves.map((m) => [m.body, m.rotate.angle])).toEqual([['Peg (2)', 90], ['Peg (3)', 180], ['Peg (4)', 270]]);
    expect(moves[0]).toMatchObject({ copy: true, bodies: [{ body: 'Peg' }], rotate: { axis: [0, 1, 0], origin: [10, 0, 0] } });
    const part = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['Block'] }), sketch(3), extrude(4, 3, { body_names: ['Peg'] }), { id: 5, name: 'Arc', type: 'pattern', suppressed: false, bodies: ['Peg'], features: [], pattern: { type: 'circular', axis: [0, 0, 1], origin: [0, 0, 0], count: '3', angle: '90 deg' } }]), 'x');
    expect((part.part!.features as Array<Record<string, any>>).filter((x) => x.type === 'moveBody').map((m) => m.rotate.angle)).toEqual([45, 90]);   // a part circle spreads the copies over its angle, ends included
  });
  it('a pattern or a mirror lists its seeds by feature id (features: [4]): read as the feature of that id', async () => {
    const pat = (pattern: Record<string, unknown>, features: unknown[] = [4]) => ({ id: 5, name: 'Pat', type: 'pattern', suppressed: false, features, pattern });
    const make = (extra: unknown[], over: Record<string, unknown> = {}) => importSolidcraftDocument(doc([sketch(1), extrude(2, 1), sketch(3), extrude(4, 3, { operation: 'join', ...over }), ...extra]), 'x');
    const feats = (r: Awaited<ReturnType<typeof make>>) => r.part!.features as Array<Record<string, any>>;
    // about their z through the origin: our world y axis, as before
    const onAxis = await make([pat({ type: 'circular', axis: [0, 0, 1], origin: [0, 0, 0], count: '4', angle: '360 deg' })]);
    expect(onAxis.rows.map((x) => x.status), JSON.stringify(onAxis.rows)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    const seed = feats(onAxis).find((x) => x.name === 'E4')!.id;
    expect(feats(onAxis).find((x) => x.type === 'cpattern')).toMatchObject({ seeds: [seed], axis: { kind: 'axis', axis: 'y' }, count: 4, angle: 360 });
    // about an axis away from the origin (their x through (-698, 0, 180), as a brake disc): a free axis, point and direction in our Y-up world
    const off = await make([pat({ type: 'circular', axis: [1, 0, 0], origin: [-698, 0, 180], count: '36', angle: '360 deg' })]);
    expect(feats(off).find((x) => x.type === 'cpattern')).toMatchObject({ seeds: [seed], axis: { kind: 'axis', point: [-698, 180, 0], dir: [1, 0, 0] }, count: 36 });
    expect(feats(off).find((x) => x.type === 'cpattern')!.reverse).toBeUndefined();
    // a rectangular pattern and a mirror by id too; a name is still a name
    const rect = await make([pat({ type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '20' })]);
    expect(feats(rect).find((x) => x.type === 'lpattern')).toMatchObject({ seeds: [seed], count: 3 });
    const byName = await make([pat({ type: 'rectangular', dir1: [1, 0, 0], count1: '2', spacing1: '20' }, ['E4'])]);
    expect(feats(byName).find((x) => x.type === 'lpattern')).toMatchObject({ seeds: [seed] });
    const mir = await make([{ id: 5, name: 'Mir', type: 'mirror', suppressed: false, features: [4], plane: { type: 'origin', name: 'YZ' } }]);
    expect(feats(mir).find((x) => x.type === 'mirror')).toMatchObject({ seeds: [seed] });
    // a rectangular pattern of a seed that adds to a named body through a tool body (and a combine) is not repeated yet: a placeholder, saying why,
    // and its tool body is not kept for it (the seed's own combine uses it up)
    const tool = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['Disc'] }), sketch(3), extrude(4, 3, { operation: 'join', participants: ['Disc'] }),
      pat({ type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '20' })]), 'x');
    expect(tool.rows.find((x) => x.name === 'Pat')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/a pattern of "E4", which adds to or cuts named bodies through a tool body/) });
    expect(feats(tool).find((x) => x.name === 'Pat')).toMatchObject({ type: 'importedUnsupported', suppressed: true });
    expect(feats(tool).filter((x) => x.type === 'deleteBody')).toEqual([]);
    expect(feats(tool).find((x) => x.type === 'combine')).toMatchObject({ keepTools: false });
  });
  it('a circular pattern of a seed that joins or cuts named bodies through a tool body: turned copies of the tool body, one combine with the target, then the tool body goes', async () => {
    const pat = { id: 5, name: 'Vanes', type: 'pattern', suppressed: false, features: [4], pattern: { type: 'circular', axis: [1, 0, 0], origin: [-698, 0, 180], count: '4', angle: '360 deg' } };
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['Disc'] }), sketch(3), extrude(4, 3, { operation: 'join', participants: ['Disc'] }), pat]), 'x');
    expect(r.rows.map((x) => x.status), JSON.stringify(r.rows)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    const f = r.part!.features as Array<Record<string, any>>;
    // the seed's own combine keeps its tool body for the pattern
    expect(f.find((x) => x.type === 'combine' && x.name === 'E4')).toMatchObject({ op: 'union', target: { body: 'Disc' }, tools: [{ body: '__tool4' }], keepTools: true });
    const copies = f.filter((x) => x.type === 'moveBody');
    expect(copies.map((m) => [m.body, m.rotate.angle])).toEqual([['__tool4c1', 90], ['__tool4c2', 180], ['__tool4c3', 270]]);
    expect(copies[0]).toMatchObject({ copy: true, bodies: [{ body: '__tool4' }], rotate: { axis: [1, 0, 0], origin: [-698, 180, 0] } });
    const comb = f.find((x) => x.type === 'combine' && x.name === 'Vanes (E4)')!;
    expect(comb).toMatchObject({ op: 'union', target: { body: 'Disc' }, tools: [{ body: '__tool4c1' }, { body: '__tool4c2' }, { body: '__tool4c3' }], keepTools: false });
    const del = f.findIndex((x) => x.type === 'deleteBody');
    expect(f[del]).toMatchObject({ bodies: [{ body: '__tool4' }] });
    expect(del).toBeGreaterThan(f.indexOf(comb));
    // a cut seed is repeated the same way, as a cut
    const cut = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['Disc'] }), sketch(3), extrude(4, 3, { operation: 'cut', participants: ['Disc'] }), pat]), 'x');
    expect((cut.part!.features as Array<Record<string, any>>).find((x) => x.type === 'combine' && x.name === 'Vanes (E4)')).toMatchObject({ op: 'cut', target: { body: 'Disc' } });
    // mirrored and patterned: the tool body stays until the later of the two has used it
    const both = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['Disc'] }), sketch(3), extrude(4, 3, { operation: 'join', participants: ['Disc'] }), pat,
      { id: 6, name: 'Mir', type: 'mirror', suppressed: false, features: [4], plane: { type: 'origin', name: 'YZ' } }]), 'x');
    const bf = both.part!.features as Array<Record<string, any>>;
    expect(both.rows.every((x) => x.status === 'converted'), JSON.stringify(both.rows)).toBe(true);
    const dels = bf.filter((x) => x.type === 'deleteBody');
    expect(dels).toHaveLength(1);
    expect(bf.indexOf(dels[0])).toBeGreaterThan(bf.findIndex((x) => x.type === 'moveBody' && x.mirror));
  });
  it('a cylinder whose side only touches the flat ring of a revolve in its body, where the kernel then fails, is moved 0.01 mm off it, with a note; kept only when that helps', async () => {
    // a ring revolved about their x from the square x 10..20, y 0..10 (flat faces at x = 10 and x = 20), and a pin of radius 2 along their z at
    // x = 8, y = 5 joined to it: its side touches the face x = 10 along a line (as a brake hose against a caliper face)
    const ringSk = { id: 1, name: 'RS', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { points: [{ id: 'origin', pos: [0, 0] }, { id: 'a', pos: [10, 0] }, { id: 'b', pos: [20, 0] }, { id: 'c', pos: [20, 10] }, { id: 'd', pos: [10, 10] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }], constraints: [] } };
    const ring = { id: 2, name: 'Ring', type: 'revolve', suppressed: false, sketch: 1, profiles: { type: 'all' }, axis: { type: 'sketch_axis', axis: 'x' }, angle: '360 deg', operation: 'new_body', body_names: ['B'] };
    const pin = { id: 3, name: 'Pin', type: 'cylinder', suppressed: false, base: [8, 5, -2], axis: [0, 0, 1], radius: '2', height: '4', operation: 'join', participants: ['B'] };
    const seen: number[] = [];
    const run = (fixes: boolean) => importSolidcraftDocument(doc([ringSk, ring, pin]), 'x', {
      regenErrors: async (part) => {
        const f = part.features as Array<Record<string, any>>;
        seen.push(f.length);
        const ext = f.find((x) => x.type === 'extrude' && x.name === 'Pin')!;
        const moved = f.some((x) => x.type === 'moveBody');
        return moved && fixes ? [] : [{ feature: 'F9', code: 'booleanFailed', faces: [`${ext.id}.S.e1`, 'F2.S.e4'], at: [10, 0, -5] }];
      },
    });
    const r = await run(true);
    expect(r.rows.map((x) => x.status), JSON.stringify(r.rows)).toEqual(['converted', 'converted', 'converted']);
    const f = r.part!.features as Array<Record<string, any>>;
    const ext = f.find((x) => x.type === 'extrude' && x.name === 'Pin')!;
    const mv = f.find((x) => x.type === 'moveBody')!;
    expect(f.indexOf(mv)).toBe(f.indexOf(ext) + 1);   // right after the pin, before its join
    expect(mv).toMatchObject({ bodies: [{ body: ext.body }], translate: [-0.01, 0, 0] });   // away from the face, to the side of its own axis
    expect(r.rows.find((x) => x.name === 'Pin')!.notes).toEqual([expect.stringMatching(/^moved 0.01 mm, its axis from x = 8 to 7.99 \(their axes\).*a stopgap/)]);
    expect(r.summary.notes).toBe(1);
    expect(seen).toHaveLength(2);
    // the move does not help: taken back, no note
    const no = await run(false);
    expect((no.part!.features as Array<Record<string, any>>).some((x) => x.type === 'moveBody')).toBe(false);
    expect(no.summary.notes).toBe(0);
    // no failure: nothing is moved and nothing is said
    const fine = await importSolidcraftDocument(doc([ringSk, ring, pin]), 'x', { regenErrors: async () => [] });
    expect((fine.part!.features as Array<Record<string, any>>).some((x) => x.type === 'moveBody')).toBe(false);
    // a pin against the flat face of a box (an extrude's side, like a rail against a mount) is left to the kernel: not even rebuilt
    const box = { id: 1, name: 'Block', type: 'box', suppressed: false, corner: [0, 0, 0], length: '10', width: '10', height: '10', operation: 'new_body', body_names: ['B'] };
    const pinX = { ...pin, id: 2, base: [12, 0, 5], axis: [0, 1, 0], height: '10' };
    let calls = 0;
    await importSolidcraftDocument(doc([box, pinX]), 'x', { regenErrors: async () => { calls++; return []; } });
    expect(calls).toBe(0);
  });
  it('the nudge follows combines of any depth (a pin joined into a body that is then joined into the ringed body), and the move is always noted', async () => {
    const ringSk = { id: 1, name: 'RS', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { points: [{ id: 'origin', pos: [0, 0] }, { id: 'a', pos: [10, 0] }, { id: 'b', pos: [20, 0] }, { id: 'c', pos: [20, 10] }, { id: 'd', pos: [10, 10] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }], constraints: [] } };
    const ring = { id: 2, name: 'Ring', type: 'revolve', suppressed: false, sketch: 1, profiles: { type: 'all' }, axis: { type: 'sketch_axis', axis: 'x' }, angle: '360 deg', operation: 'new_body', body_names: ['Main'] };
    // the pin is joined into "Mid" (a block of its own beside it), and "Mid" is then joined into "Main": pin -> Mid -> Main
    const block = { id: 3, name: 'Block', type: 'box', suppressed: false, corner: [0, 0, -10], length: '8', width: '10', height: '4', operation: 'new_body', body_names: ['Mid'] };
    const pin = { id: 4, name: 'Pin', type: 'cylinder', suppressed: false, base: [8, 5, -2], axis: [0, 0, 1], radius: '2', height: '4', operation: 'join', participants: ['Mid'] };
    const merge = { id: 5, name: 'Join', type: 'combine', suppressed: false, target: 'Main', tools: ['Mid'], operation: 'join', keep_tools: false };
    const rebuilt: string[][] = [];
    const r = await importSolidcraftDocument(doc([ringSk, ring, block, pin, merge]), 'x', {
      regenErrors: async (part) => {
        const f = part.features as Array<Record<string, any>>;
        rebuilt.push(f.filter((x) => x.type === 'combine').map((x) => x.target.body));
        const ext = f.find((x) => x.type === 'extrude' && x.name === 'Pin')!;
        return f.some((x) => x.type === 'moveBody') ? [] : [{ feature: 'F9', code: 'booleanFailed', faces: [`${ext.id}.S.e1`, 'F2.S.e4'], at: [10, 0, -5] }];
      },
    });
    expect(r.rows.map((x) => x.status), JSON.stringify(r.rows)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    // the pin's contact is with "Main", two combines away: found, and "Main" is what was rebuilt
    expect(rebuilt.length).toBe(2);
    expect(rebuilt[0]).toContain('Main');
    const f = r.part!.features as Array<Record<string, any>>;
    expect(f.find((x) => x.type === 'moveBody')).toMatchObject({ translate: [-0.01, 0, 0] });
    const notes = r.rows.find((x) => x.name === 'Pin')!.notes!;
    expect(notes).toHaveLength(1);
    expect(noteKind(notes[0])).toBe('nudged');
    expect(notes[0]).toMatch(/from x = 8 to 7.99 .*"Main"/);
  });
  it('progress is reported as the features are read, and an aborted import is refused as cancelled', async () => {
    const d = doc([sketch(1), extrude(2, 1), sketch(3), extrude(4, 3)]);
    const seen: Array<[number, number]> = [];
    expect((await importSolidcraftDocument(d, 'x', { onProgress: (a, b) => seen.push([a, b]) })).part).toBeTruthy();
    expect(seen).toEqual([[0, 4]]);
    const stop = new AbortController(); stop.abort();
    expect((await importSolidcraftDocument(d, 'x', { signal: stop.signal })).refused).toBe('cancelled');
  });
  it('a body that does not exist at that point is reported, not guessed; a one-body file keeps the plain add', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['A'] }), { id: 3, name: 'Gone', type: 'remove', suppressed: false, bodies: ['B'] }, { id: 4, name: 'Tool', type: 'combine', suppressed: false, target: 'A', tools: ['Nope'], operation: 'cut' }]), 'x');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'unsupported', 'unsupported']);
    expect(r.rows[2].reason).toMatch(/body "B", which does not exist/);
    const one = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { body_names: ['A'] })]), 'x');
    expect((one.part!.features as Array<Record<string, any>>).find((x) => x.type === 'extrude')).toMatchObject({ op: 'add' });
  });
  it('malformed feature data is reported per feature, never thrown', async () => {
    const circle = { id: 1, name: 'Bad', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { points: [], curves: [{ id: 'c1', type: 'circle', c: 0, r: 2 }], constraints: [] } };
    const r = await importSolidcraftDocument(doc([circle, sketch(2), extrude(3, 2), { id: 4, name: 'NoSketch', type: 'extrude' }]), 'x');
    expect(r.rows.map((x) => x.status)).toEqual(['unsupported', 'converted', 'converted', 'unsupported']);
    expect(r.rows[0].reason).toMatch(/could not read this feature/);
    expect(r.part!.features.filter((x) => (x as { type: string }).type === 'importedUnsupported')).toHaveLength(2);
  });
  it('legacy_per_side (older designs, 538 extrudes of one real file) reads as the plain distance one way, and is refused with a second distance', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { extent: { convention: 'legacy_per_side', direction: 'positive', distance: '7' } }), sketch(3), extrude(4, 3, { operation: 'join', extent: { convention: 'legacy_per_side', direction: 'positive', distance: '7', distance2: '3' } })]), 'x');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'unsupported']);
    expect(r.rows[3].reason).toMatch(/second distance/);
    expect((r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'extrude')).toMatchObject({ type: 'extrude', op: 'add' });
  });
  it('an extent without a convention (older files) is the total distance; profiles chosen by curves become regions', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { extent: { direction: 'positive', distance: '7' }, profiles: { type: 'curves', loops: [['l1', 'l2', 'l3', 'l4']] } })]), 'old');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted']);
    expect((r.part!.features as Array<Record<string, any>>)[1]).toMatchObject({ depth: 7, regions: ['e1', 'e2', 'e3', 'e4'] });
    // loops as objects with `curves`, and a curve that is not there
    const r2 = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { profiles: { type: 'curves', loops: [{ curves: ['l1', 'l9'] }] } })]), 'old');
    expect(r2.rows[1].reason).toMatch(/not in the sketch/);
  });
  it('a refused extent, direction and chosen profiles', async () => {
    const r = await importSolidcraftDocument(doc([sketch(1), extrude(2, 1, { extent: { convention: 'symmetric', direction: 'positive', distance: '5' } }), extrude(3, 1, { extent: { convention: 'total_distance', direction: 'both', distance: '5' } }), extrude(4, 1, { profiles: { type: 'some' } })]), 'x');
    expect(r.rows.slice(1).map((x) => x.status)).toEqual(['unsupported', 'unsupported', 'unsupported']);
  });
  it('cylinder on each axis lands on the plane across it (Y-up); a negative axis runs the other way', async () => {
    const cyl = (axis: number[], base: number[]) => ({ id: 1, name: 'C', type: 'cylinder', suppressed: false, axis, base, radius: '4', height: '10', operation: 'new_body' });
    const feats = async (axis: number[], base = [0, 0, 0]) => (await importSolidcraftDocument(doc([cyl(axis, base)]), 'c')).part!.features as Array<Record<string, any>>;
    // their X, Y, Z axes: our right, front and top planes (their Z, the up axis, is our Y, the top plane's normal)
    for (const [axis, plane] of [[[1, 0, 0], 'right'], [[0, 1, 0], 'front'], [[0, 0, 1], 'top']] as Array<[number[], string]>) {
      expect((await feats(axis)).find((x) => x.type === 'sketch')!.plane).toEqual({ kind: 'std', id: plane });
    }
    // along +Z (up) the boss grows along our +Y with no flip; along -Z it runs down, so the extrude is flipped
    expect((await feats([0, 0, 1])).find((x) => x.type === 'extrude')!.flip).toBeUndefined();
    expect((await feats([0, 0, -1])).find((x) => x.type === 'extrude')!.flip).toBe(true);
    // a base off the origin: their (bx, by, bz) = (7, 5, 3) with the axis up is our top plane at y = 3, centre at their (7, 5)
    const f = await feats([0, 0, 1], [7, 5, 3]);
    expect(f.find((x) => x.type === 'plane')!.offset).toBe(3);
    expect(f.find((x) => x.type === 'sketch')!.points[1]).toMatchObject({ x: 7, y: 5 });
    // an axis that is not one of the three stands the circle on a plane of ours given as a frame, with the axis as its normal
    const slanted = await importSolidcraftDocument(doc([cyl([1, 1, 0], [0, 0, 0])]), 'c');
    expect(slanted.rows[0].status).toBe('converted');
    expect(slanted.part!.features.find((x: any) => x.type === 'plane')).toMatchObject({ mode: 'frame' });
    expect((await importSolidcraftDocument(doc([cyl([0, 0, 0], [0, 0, 0])]), 'c')).rows[0].status).toBe('unsupported');
  });
});

describe('planes, extents and features beyond the basics', () => {
  const sq = (id: number, name: string, plane: unknown, pts = [[0, 0], [10, 0], [10, 10], [0, 10]], extra: Record<string, unknown> = {}) => ({
    id, name, type: 'sketch', suppressed: false, plane,
    sketch: { points: [{ id: 'origin', pos: [0, 0] }, ...pts.map((p, i) => ({ id: `p${i + 1}`, pos: p }))], curves: pts.map((_, i) => ({ id: `l${i + 1}`, type: 'line', a: i + 1, b: ((i + 1) % pts.length) + 1 })), constraints: [], ...extra },
  });
  const ext = (id: number, sk: number, over: Record<string, unknown> = {}) => ({ id, name: `E${id}`, type: 'extrude', suppressed: false, sketch: sk, profiles: { type: 'all' }, operation: 'new_body', extent: { direction: 'positive', distance: '5' }, ...over });
  const doc = (features: unknown[]) => ({ format: 'solidcraft/30', units: 'mm', params: [], features });
  const F = (r: { part: { features: unknown[] } | null }) => r.part!.features as Array<Record<string, any>>;

  it('a sphere is one sphere row at the centre (their Z up becomes our Y up)', async () => {
    const ball = { id: 1, name: 'Ball', type: 'sphere', suppressed: false, center: [10, 20, 30], radius: '4', operation: 'new_body' };
    const r = await importSolidcraftDocument(doc([ball]), 's');
    expect(r.rows[0].status).toBe('converted');
    expect(F(r)).toEqual([expect.objectContaining({ type: 'sphere', op: 'add', center: [10, 30, -20], radius: 4 })]);
  });

  it('a body transfer that moves nothing is skipped (the bodies stay), one that moves them is reported', async () => {
    const I = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    const tr = (id: number, transform: number[][]) => ({ id, name: `T${id}`, type: 'body_transfer', suppressed: false, bodies: ['Body1'], from: 0, to: 7, component: 7, transform });
    const r = await importSolidcraftDocument(doc([sq(1, 'S', { type: 'origin', name: 'XY' }), ext(2, 1), tr(3, I), tr(4, [[1, 0, 0, 5], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]])]), 'bt');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'skipped', 'unsupported']);
    expect(r.rows[3].reason).toMatch(/also moves/);
    expect(r.geometryComplete).toBe(false);
    expect((await importSolidcraftDocument(doc([sq(1, 'S', { type: 'origin', name: 'XY' }), ext(2, 1), tr(3, I)]), 'bt')).geometryComplete).toBe(true);
  });

  it('a sketch on a face or custom plane carries its own frame: an axis-aligned one lands on a standard plane with an offset and an in-plane shift', async () => {
    // their frame: origin (10, 0, 0), x along their Y, y along their Z (a face of the part at x = 10, normal +X): our right plane, 10 along its normal (+X)
    const face = { type: 'face', name: 'F2:side:l1', at: [10, 0, 0], anchor: {}, plane: { origin: [10, 0, 0], x_dir: [0, 1, 0], y_dir: [0, 0, 1] } };
    const r = await importSolidcraftDocument(doc([sq(1, 'S', { type: 'origin', name: 'XY' }), ext(2, 1), sq(3, 'On face', face), ext(4, 3, { operation: 'join' })]), 'f');
    const f = F(r);
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'converted']);
    const pl = f.find((x) => x.type === 'plane')!;
    expect(pl).toMatchObject({ mode: 'offset', base: { kind: 'std', id: 'right' }, offset: 10 });
    const sk = f.filter((x) => x.type === 'sketch')[1];
    expect(sk.plane).toEqual({ kind: 'feature', id: pl.id });
    // their (x, y) of this frame is our right plane's (y, x)?: their frame x -> their Y -> our -Z = our right x; their frame y -> their Z -> our Y = our right y
    expect(sk.points[2]).toMatchObject({ x: 10, y: 0 });
    // a tilted frame becomes a plane of ours given as origin and two directions; the sketch keeps its own coordinates
    const tilted = { type: 'custom', plane: { origin: [0, 0, 0], x_dir: [1, 0, 0], y_dir: [0, 0.7071, 0.7071] } };
    const tp = (await importSolidcraftDocument(doc([sq(1, 'T', tilted)]), 't')).part!.features as any[];
    expect(tp[0]).toMatchObject({ type: 'plane', mode: 'frame', origin: [0, 0, 0], xDir: [1, 0, 0] });
    expect(tp[1]).toMatchObject({ type: 'sketch', plane: { kind: 'feature', id: tp[0].id } });
    expect(tp[1].points[2]).toMatchObject({ x: 10, y: 0 });
    // an origin of the frame that is not at zero shifts the sketch in-plane
    const shifted = { type: 'custom', plane: { origin: [3, 4, 0], x_dir: [1, 0, 0], y_dir: [0, 1, 0] } };
    const rs = await importSolidcraftDocument(doc([sq(1, 'Sh', shifted)]), 's');
    expect(F(rs)[0].points[2]).toMatchObject({ x: 13, y: 4 });   // their (10, 0) on top of the frame origin (3, 4)
  });
  it('a profile corner on the sketch origin of a moved plane stays on that origin, not on the origin of our plane', async () => {
    // their sketch origin is the plane's origin (3, 4); a corner coincident with it must land there (it used to land on our own origin (0, 0))
    const shifted = { type: 'custom', plane: { origin: [3, 4, 0], x_dir: [1, 0, 0], y_dir: [0, 1, 0] } };
    const rs = await importSolidcraftDocument(doc([sq(1, 'Sh', shifted, undefined, { constraints: [{ type: 'coincident', p: 0, q: 1 }] })]), 's');
    const sk = F(rs)[0];
    const corner = sk.points.find((q: any) => q.id !== 'O' && Math.abs(q.x - 3) < 1e-9 && Math.abs(q.y - 4) < 1e-9);
    expect(corner).toBeTruthy();
    expect(sk.entities.filter((e: any) => e.p1 === 'O' || e.p2 === 'O')).toHaveLength(0);
    // with the plane origin at zero the corner still is our fixed origin
    const flat = await importSolidcraftDocument(doc([sq(1, 'Fl', { type: 'origin', name: 'XY' }, undefined, { constraints: [{ type: 'coincident', p: 0, q: 1 }] })]), 'f');
    expect(F(flat)[0].entities.some((e: any) => e.p1 === 'O' || e.p2 === 'O')).toBe(true);
  });
  it('construction planes: a sketch offset from one, and a mirror about one', async () => {
    const cp = { id: 2, name: 'Mid', type: 'construction_plane', suppressed: false, plane: { type: 'offset', base: { type: 'origin', name: 'YZ' }, distance: '-5' } };
    const sk = sq(3, 'S', { type: 'offset', base: { type: 'construction', name: 'Mid' }, distance: '2' });
    const r = await importSolidcraftDocument(doc([sq(1, 'B', { type: 'origin', name: 'XY' }), ext(4, 1), cp, sk, ext(5, 3, { operation: 'join' }), { id: 6, name: 'Mir', type: 'mirror', suppressed: false, features: ['E5'], plane: { type: 'construction', name: 'Mid' } }]), 'c');
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted', 'converted']);
    const f = F(r);
    // YZ at -5, then +2 more along its normal (+X): their x = -3, our right plane offset -3
    expect(f.find((x) => x.type === 'plane' && x.offset === -3)).toBeTruthy();
    const mir = f.find((x) => x.type === 'mirror')!;
    expect(mir.seeds).toEqual([f.find((x) => x.type === 'extrude' && x.name === 'E5')!.id]);
    expect(f.find((x) => x.id === mir.plane.id)).toMatchObject({ type: 'plane', offset: -5 });
  });
  it('through-all cuts, negative distances, and extents that cannot be mapped', async () => {
    const base = [sq(1, 'B', { type: 'origin', name: 'XY' }), ext(2, 1, { extent: { direction: 'positive', distance: '20' } }), sq(3, 'C', { type: 'origin', name: 'XY' })];
    const cut = async (extent: Record<string, unknown>) => F(await importSolidcraftDocument(doc([...base, ext(4, 3, { operation: 'cut', extent })]), 'x'));
    expect((await cut({ direction: 'positive', distance: '0', through_all: true })).at(-1)).toMatchObject({ op: 'cut', end: 'through' });
    // "-100" going positive is 100 going negative: the same cut as 100 negative
    const neg = (await cut({ direction: 'positive', distance: '-100' })).at(-1)!;
    const same = (await cut({ direction: 'negative', distance: '100' })).at(-1)!;
    expect(neg).toMatchObject({ depth: 100 }); expect(neg.flip).toBe(same.flip); expect(neg.depth).toBe(same.depth);
    const bad = await importSolidcraftDocument(doc([...base, ext(4, 3, { operation: 'cut', extent: { direction: 'positive', distance: '4', to: [1, 2, 3] } }), ext(6, 3, { operation: 'cut', extent: { direction: 'positive', distance: '0' } })]), 'x');
    expect(bad.rows.slice(3).map((x) => x.status)).toEqual(['converted', 'unsupported']);
    expect((bad.rows[3].notes ?? []).join(' ')).toMatch(/stops at a face/);
    // a start offset moves the sketch along the extrude direction: a copy of it on an offset plane, depth unchanged
    const off = await importSolidcraftDocument(doc([...base, ext(4, 3, { operation: 'cut', extent: { direction: 'positive', distance: '4', start_offset: '2' } })]), 'x');
    expect(off.rows[3].status).toBe('converted');
    const moved = off.part!.features.filter((q) => q.type === 'plane');
    expect(moved.at(-1)).toMatchObject({ mode: 'offset', offset: 2 });
    expect(off.part!.features.at(-1)).toMatchObject({ type: 'extrude', depth: 4 });
  });
  it('a profile that uses only part of a longer line gets its own outline; a whole loop keeps selecting by curve', async () => {
    // an outer 70 x 84 rectangle with two horizontal lines across at y = -31 and y = 31; the strip between them is chosen by l1, l5, l4, l7
    const pts = [[-35, -42], [-35, 42], [35, -42], [35, 42], [-35, -31], [35, -31], [35, 31], [-35, 31]];
    const lines: Array<[number, number]> = [[1, 2], [3, 4], [1, 3], [2, 4], [5, 6], [7, 8]];
    const s2 = { id: 3, name: 'Strip', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' }, sketch: { points: [{ id: 'origin', pos: [0, 0] }, ...pts.map((p, i) => ({ id: `p${i + 1}`, pos: p }))], curves: lines.map(([a, b], i) => ({ id: `l${i + 1}`, type: 'line', a, b })), constraints: [] } };
    // loop order: left side l1, bottom of strip l5, right side l2, top of strip l6
    const r = await importSolidcraftDocument(doc([sq(1, 'B', { type: 'origin', name: 'XY' }), ext(2, 1), s2, ext(4, 3, { operation: 'join', profiles: { type: 'curves', loops: [['l1', 'l5', 'l2', 'l6']] }, extent: { direction: 'positive', distance: '18' } })]), 'strip');
    const f = F(r);
    const prof = f.filter((x) => x.type === 'sketch').at(-1)!;
    expect(prof.name).toBe('E4 profile');
    expect(prof.visible).toBe(false);
    // four corners: x = +-35, y = -31 and 31
    const xy = prof.points.slice(1).map((p: any) => [p.x, p.y]).sort();
    expect(xy).toEqual([[-35, -31], [-35, 31], [35, -31], [35, 31]]);
    expect(f.at(-1)!.sketch).toBe(prof.id);
    expect(f.at(-1)!.regions).toBeUndefined();
    // a loop made of whole curves still selects by curve id
    const whole = await importSolidcraftDocument(doc([sq(1, 'B', { type: 'origin', name: 'XY' }), ext(2, 1, { profiles: { type: 'curves', loops: [['l1', 'l2', 'l3', 'l4']] } })]), 'w');
    expect(F(whole).at(-1)!.regions).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(F(whole).filter((x) => x.type === 'sketch')).toHaveLength(1);
  });
  it('an edge the file names by its two faces gets those names as a hint for when its stored position is stale', async () => {
    const seen: unknown[] = [];
    const resolver: EdgeResolver = async (_p, pts, hints) => { seen.push(hints?.[0]?.faces); return pts.map((p) => ({ faces: ['a', 'b'], at: p })); };
    const d = doc([
      sq(1, 'B', { type: 'origin', name: 'XY' }), ext(2, 1, { extent: { direction: 'positive', distance: '10' } }),
      { id: 3, name: 'Round', type: 'fillet', suppressed: false, edges: [[10, 5, 10]], edge_names: ['F2:side:l1|F2:start'], radius: '1' },
      { id: 4, name: 'Odd', type: 'fillet', suppressed: false, edges: [[10, 5, 10]], edge_names: ['F6:inner:F2:side:l1|F2:start'], radius: '1' },
      { id: 5, name: 'Piece', type: 'fillet', suppressed: false, edges: [[10, 5, 10]], edge_names: ['F2:side:l1#2|F2:start#1'], radius: '1' },
    ]);
    const r = await importSolidcraftDocument(d, 'm', { resolver });
    expect(r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    const ext2 = F(r).find((x) => x.type === 'extrude')!.id;
    expect(seen[0]).toEqual([{ prefix: `${ext2}.S.e1` }, { prefix: `${ext2}.C0` }]);
    expect(seen[1]).toBeUndefined();   // a name of another form gives no hint
    expect(seen[2]).toEqual(seen[0]);   // pieces of a split face (#1, #2, format 31 and later) name the same faces
  });
  it('revolve about the sketch axis, loft, rectangular pattern, chamfer, shell and offset face', async () => {
    const calls: unknown[][] = [];
    const resolver: EdgeResolver = async (_p, pts) => { calls.push(pts); return pts.map((p) => ({ faces: ['a', 'b'], at: p })); };
    const faceResolver: FaceResolver = async (_p, pts) => { calls.push(pts); return pts.map((_, i) => `F2.S.e${i + 1}`); };
    const d = doc([
      sq(1, 'B', { type: 'origin', name: 'XY' }), ext(2, 1, { extent: { direction: 'positive', distance: '10' } }),
      { id: 3, name: 'Ch', type: 'chamfer', suppressed: false, edges: [[10, 5, 10]], distance: '1.5 mm' },
      { id: 4, name: 'Sh', type: 'shell', suppressed: false, faces: [[5, 5, 10]], thickness: '1', direction: 'inside' },
      { id: 5, name: 'Raise', type: 'offset_face', suppressed: false, faces: [[5, 5, 0]], distance: '2' },
      sq(6, 'H', { type: 'origin', name: 'XY' }), ext(7, 6, { name: 'Hole1', operation: 'cut', extent: { direction: 'positive', distance: '4' } }),
      { id: 8, name: 'Grid', type: 'pattern', suppressed: false, features: ['Hole1'], pattern: { type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '12 mm', dir2: [0, 1, 0], count2: '2', spacing2: '9' } },
    ]);
    const r = await importSolidcraftDocument(d, 'm', { resolver, faceResolver });
    expect(r.rows.map((x) => `${x.name}:${x.status}`)).toEqual(['B:converted', 'E2:converted', 'Ch:converted', 'Sh:converted', 'Raise:converted', 'H:converted', 'Hole1:converted', 'Grid:converted']);
    const f = F(r);
    expect(f.find((x) => x.type === 'chamfer')).toMatchObject({ chamferType: 'equal', distance: 1.5 });
    expect(f.find((x) => x.type === 'shell')).toMatchObject({ thickness: 1, faces: ['F2.S.e1'] });
    expect(f.find((x) => x.type === 'moveFace')).toMatchObject({ mode: 'offset', distance: 2 });
    // the positions the resolvers got are in OUR world: their (10, 5, 10) is (10, 10, -5)
    expect(calls[0]).toEqual([[10, 10, -5]]);
    // 3 x 2: their X stays X, their Y is our -Z (a reversed direction)
    const lp = f.filter((x) => x.type === 'lpattern');
    expect(lp).toHaveLength(2);
    expect(lp[0]).toMatchObject({ dir: { kind: 'axis', axis: 'x' }, count: 3, spacing: 12, reverse: false });
    expect(lp[1]).toMatchObject({ dir: { kind: 'axis', axis: 'z' }, count: 2, spacing: 9, reverse: true });
    expect(lp[1].seeds).toContain(lp[0].id);   // the second direction repeats the first row too
    // without the resolvers they are reported, not guessed
    const bare = await importSolidcraftDocument(d, 'm');
    expect(bare.rows.filter((x) => x.status === 'unsupported').map((x) => x.name)).toEqual(['Ch', 'Sh', 'Raise']);
  });
  it('a revolve about the sketch y axis adds a construction line along it, mapped to our plane axes', async () => {
    const rev = (axis: string) => ({ id: 2, name: 'R', type: 'revolve', suppressed: false, sketch: 1, profiles: { type: 'all' }, axis: { type: 'sketch_axis', axis }, angle: '180 deg', operation: 'new_body' });
    const r = await importSolidcraftDocument(doc([sq(1, 'P', { type: 'origin', name: 'XZ' }, [[1, 0], [3, 0], [3, 5], [1, 5]]), rev('y')]), 'r');
    const f = F(r);
    const sk = f[0], rv = f[1];
    const ax = sk.entities.find((e: any) => e.id === rv.axis);
    expect(ax).toMatchObject({ type: 'line', construction: true });
    // their XZ plane maps to our front with y reversed: their sketch y axis is our -y
    const a = sk.points.find((p: any) => p.id === ax.p1), b = sk.points.find((p: any) => p.id === ax.p2);
    expect([b.x - a.x, b.y - a.y]).toEqual([0, -10]);
    expect(rv).toMatchObject({ op: 'add', angle: 180, end: 'blind' });
    expect((await importSolidcraftDocument(doc([sq(1, 'P', { type: 'origin', name: 'XZ' }), rev('z')]), 'r')).rows[1].status).toBe('unsupported');
  });
});

describe('sketch constraints', () => {
  // a 20 x 10 rectangle on their XY plane, plus a circle and an arc-less set of dimensions; points: 0 origin, 1..4 corners, 5 circle centre
  const sketch = (constraints: unknown[], plane = { type: 'origin', name: 'XY' }) => ({
    id: 1, name: 'S', type: 'sketch', suppressed: false, plane,
    sketch: {
      points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [20, 0] }, { id: 'p3', pos: [20, 10] }, { id: 'p4', pos: [0, 10] }, { id: 'p5', pos: [10, 5] }, { id: 'p6', pos: [10, 0] }],
      curves: [
        { id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 },
        { id: 'c1', type: 'circle', c: 5, r: 2 },
      ],
      constraints,
    },
  });
  const run = async (constraints: unknown[], plane?: { type: string; name: string }) => {
    const r = await importSolidcraftDocument({ format: 'solidcraft/30', units: 'mm', params: [], features: [sketch(constraints, plane)] } as never, 'c');
    const sk = (r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'sketch')!;
    return { r, cons: sk.constraints as Array<{ type: string; refs: string[]; value?: number }> };
  };
  it('carries midpoint, distances, radius, diameter, tangent, collinear, symmetric and point on curve', async () => {
    const { r, cons } = await run([
      { id: 'k1', type: 'midpoint', l: 0, p: 6 },
      { id: 'k2', type: 'distance_x', p: 1, q: 2, value: 20, param: 'd1' },
      { id: 'k3', type: 'distance_y', p: 2, q: 3, value: 10 },
      { id: 'k4', type: 'distance', p: 1, q: 3, value: 22.36 },
      { id: 'k5', type: 'radius', c: 4, value: 2 },
      { id: 'k6', type: 'diameter', c: 4, value: 4 },
      { id: 'k7', type: 'collinear', a: 0, b: 2 },
      { id: 'k8', type: 'symmetric', p: 1, q: 2, l: 3 },
      { id: 'k9', type: 'point_on_curve', p: 5, c: 4 },
      { id: 'k10', type: 'point_on_curve', p: 6, c: 0 },
      { id: 'k11', type: 'tangent', a: 0, b: 4 },
    ]);
    expect(cons.map((c) => c.type)).toEqual(['midpoint', 'hdist', 'vdist', 'distance', 'radius', 'diameter', 'collinear', 'symmetric', 'pointOnCircle', 'pointOnLine', 'tangent']);
    expect(cons.find((c) => c.type === 'hdist')).toMatchObject({ value: 20 });
    expect(cons.find((c) => c.type === 'radius')).toMatchObject({ value: 2 });
    expect(r.rows[0].notes ?? []).toEqual([]);
  });
  it('a plane that swaps the sketch axes turns their horizontal distance into our vertical one; unusable ones are noted, not guessed', async () => {
    // their YZ plane: their x runs along our -z and y along our y, so no swap; their XZ plane (front) keeps x and y: swap is for a plane whose u lies along our y
    const { cons } = await run([{ id: 'k1', type: 'distance_x', p: 1, q: 2, value: 20 }], { type: 'origin', name: 'XY' });
    expect(cons[0].type).toBe('hdist');
    const bad = await run([{ id: 'k1', type: 'distance_x', p: 1, q: 1, value: 20 }, { id: 'k2', type: 'radius', c: 0, value: 2 }, { id: 'k3', type: 'distance', p: 1, q: 2, value: 0 }]);
    expect(bad.cons).toEqual([]);
    expect(bad.r.rows[0].notes?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('import timings', () => {
  const doc = { format: 'solidcraft/30', units: 'mm', features: [{ id: 3, name: 'Box1', type: 'box', corner: [0, 0, 0], length: '10', width: '10', height: '10', operation: 'new_body' }] };
  it('reports the kernel questions and the mapping as phases', async () => {
    const r = await importSolidcraftDocument(doc, 'timed');
    expect(r.timings?.map((x) => x.phase)).toEqual(['kernel', 'map']);
    expect(r.timings![0]).toMatchObject({ phase: 'kernel', count: 0 });
    expect(r.timings![1].count).toBe(1);
    expect(r.timings!.every((x) => x.ms >= 0)).toBe(true);
  });
  it('adds the read phase for a file', async () => {
    const r = await importSolidcraft(new TextEncoder().encode(JSON.stringify(doc)), 'timed');
    expect(r.timings?.map((x) => x.phase)).toEqual(['read', 'kernel', 'map']);
  });
  it('has no timings for a refused file', async () => {
    expect((await importSolidcraft(new TextEncoder().encode('{"a":1}'), 'bad')).timings).toBeUndefined();
  });
});

// A closed spline extruded as a surface, then thickened (the file a user imported that came back as "2 of 4 features converted").
const surfaceThickenDoc = (over: { thicken?: Record<string, unknown>; extrude?: Record<string, unknown> } = {}) => {
  const d = JSON.parse("{\"features\":[{\"id\":1,\"name\":\"Sketch1\",\"plane\":{\"name\":\"XY\",\"type\":\"origin\"},\"sketch\":{\"constraints\":[],\"counters\":{},\"curves\":[],\"points\":[{\"fixed\":true,\"id\":\"origin\",\"pos\":[0.0,0.0]}]},\"suppressed\":false,\"type\":\"sketch\"},{\"id\":2,\"name\":\"Sketch2\",\"plane\":{\"name\":\"XY\",\"type\":\"origin\"},\"sketch\":{\"constraints\":[],\"counters\":{\"p\":5,\"s\":1},\"curves\":[{\"construction\":false,\"degree\":3,\"id\":\"s1\",\"periodic\":true,\"pts\":[0,1,2,3,4,5,0],\"type\":\"spline\"}],\"points\":[{\"fixed\":true,\"id\":\"origin\",\"pos\":[0.0,0.0]},{\"fixed\":false,\"id\":\"p1\",\"pos\":[-25.0,18.5]},{\"fixed\":false,\"id\":\"p2\",\"pos\":[-52.0,0.0]},{\"fixed\":false,\"id\":\"p3\",\"pos\":[-67.5,19.0]},{\"fixed\":false,\"id\":\"p4\",\"pos\":[-35.0,35.0]},{\"fixed\":false,\"id\":\"p5\",\"pos\":[9.5,31.0]}]},\"suppressed\":false,\"type\":\"sketch\"},{\"body_names\":[\"Body1\"],\"extent\":{\"convention\":\"total_distance\",\"direction\":\"positive\",\"distance\":\"10 mm\"},\"id\":3,\"name\":\"SurfaceExtrude1\",\"param_names\":[\"d1\"],\"profiles\":{\"profiles\":[{\"holes\":[],\"outer\":[\"s1\"]}],\"type\":\"whole_boundaries\"},\"sketch\":2,\"suppressed\":false,\"type\":\"surface_extrude\"},{\"bodies\":[\"Body1\"],\"body_names\":[\"Body2\"],\"id\":4,\"name\":\"Thicken1\",\"operation\":\"new_body\",\"param_names\":[\"d2\"],\"suppressed\":false,\"symmetric\":false,\"thickness\":\"2 mm\",\"type\":\"thicken\"}],\"format\":\"solidcraft/57\",\"format_pending\":[\"extrude-to-object-keeps-picked-placements\",\"plane-at-angle-follows-named-axis\"],\"name\":\"test\",\"next_component_color_index\":0,\"next_id\":5,\"params\":[],\"reserved_body_names\":[\"Body1\",\"Body2\"],\"units\":\"mm\"}");
  Object.assign(d.features[2], over.extrude ?? {});
  Object.assign(d.features[3], over.thicken ?? {});
  return d;
};

describe('surface extrude and thicken', () => {
  it('maps a surface extrude of a closed spline and its thicken to the kernel features', async () => {
    const r = await importSolidcraftDocument(surfaceThickenDoc(), 'test');
    expect(r.refused).toBeUndefined();
    expect(r.rows.map((x) => `${x.type}:${x.status}`)).toEqual(['sketch:converted', 'sketch:converted', 'surface_extrude:converted', 'thicken:converted']);
    expect(r.geometryComplete).toBe(true);
    const f = r.part!.features as Array<Record<string, any>>;
    const se = f.find((x) => x.type === 'surfaceExtrude')!;
    expect(se).toMatchObject({ end: 'blind', depth: 10, name: 'SurfaceExtrude1' });
    expect(se.flip).toBeUndefined();
    const th = f.find((x) => x.type === 'thicken')!;
    expect(th).toMatchObject({ surface: se.id, thickness: 2, side: 'front' });
  });
  it('a symmetric thicken is both sides, a symmetric surface extrude is the mid plane, and a negative direction flips', async () => {
    const both = await importSolidcraftDocument(surfaceThickenDoc({ thicken: { symmetric: true }, extrude: { extent: { convention: 'total_distance', direction: 'symmetric', distance: '10 mm' } } }), 'test');
    const f = both.part!.features as Array<Record<string, any>>;
    expect(f.find((x) => x.type === 'thicken')).toMatchObject({ side: 'both' });
    expect(f.find((x) => x.type === 'surfaceExtrude')).toMatchObject({ end: 'mid', depth: 10 });
    const neg = await importSolidcraftDocument(surfaceThickenDoc({ extrude: { extent: { convention: 'total_distance', direction: 'negative', distance: '10 mm' } } }), 'test');
    expect((neg.part!.features as Array<Record<string, any>>).find((x) => x.type === 'surfaceExtrude')!.flip).toBe(true);
  });
  it('says so, with the reason, for what it cannot carry', async () => {
    const cut = await importSolidcraftDocument(surfaceThickenDoc({ thicken: { operation: 'cut' } }), 'test');
    expect(cut.rows.find((x) => x.type === 'thicken')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/does "cut"/) });
    const thru = await importSolidcraftDocument(surfaceThickenDoc({ extrude: { extent: { convention: 'total_distance', direction: 'positive', through_all: true } } }), 'test');
    expect(thru.rows.find((x) => x.type === 'surface_extrude')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/plain distance/) });
    const other = await importSolidcraftDocument(surfaceThickenDoc({ thicken: { bodies: ['Nope'] } }), 'test');
    expect(other.rows.find((x) => x.type === 'thicken')!.status).toBe('unsupported');
  });
});

describe('coil start angle', () => {
  const near = (p: number[], q: number[]) => p.forEach((v, i) => expect(v).toBeCloseTo(q[i], 12));
  it('turnAbout turns x0 right-handed about the axis; quarter and whole turns are exact', () => {
    const x0: [number, number, number] = [1, 0, 0], a: [number, number, number] = [0, 0, 1];
    expect(turnAbout(x0, a, 0)).toBe(x0);
    expect(turnAbout(x0, a, 720)).toBe(x0);
    expect(turnAbout(x0, a, -360)).toBe(x0);
    expect(turnAbout(x0, a, 90)).toEqual([0, 1, 0]);
    expect(turnAbout(x0, a, 180)).toEqual([-1, 0, 0]);
    expect(turnAbout(x0, a, 540)).toEqual([-1, 0, 0]);
    expect(turnAbout(x0, a, -90)).toEqual([0, -1, 0]);
    near(turnAbout(x0, a, 30), [Math.sqrt(3) / 2, 0.5, 0]);
    // a tilted axis: the result stays square to it and a unit vector
    const t = Math.SQRT1_2, b: [number, number, number] = [t, 0, t], x1: [number, number, number] = [t, 0, -t];
    near(turnAbout(x1, b, 90), [0, 1, 0]);
    near(turnAbout(x1, b, 180), [-t, 0, t]);
    near(turnAbout(x1, b, -45), [0.5, -t, -0.5]);
  });
  const coilDoc = (o: object) => ({ format: 'solidcraft/30', units: 'mm', params: [], features: [
    { id: 1, name: 'Coil1', type: 'coil', suppressed: false, base: [0, 0, 0], axis: [0, 0, 1], operation: 'new_body', section: 'circular', diameter: '40', turns: '0.5', pitch: '20', section_size: '4', ...o },
  ] });
  const planes = async (o: object) => (await importSolidcraftDocument(coilDoc(o), 'c')).part!.features.filter((f: any) => f.type === 'plane') as Array<Record<string, any>>;
  it('puts the wire section on the plane through the helix start, for either hand', async () => {
    for (const leftHand of [false, true]) {
      const hand = leftHand ? { clockwise: true } : {};
      // their Z axis is our Y; their X stays X, so the start turns from X towards our -Z (their Y)
      const [, at0] = await planes({ ...hand });
      expect(at0.xDir).toEqual([1, 0, 0]);
      expect(at0.yDir).toEqual([0, 1, 0]);
      expect((await planes({ ...hand, start_angle: '180 deg' }))[1].xDir).toEqual([-1, 0, 0]);
      expect((await planes({ ...hand, start_angle: '540 deg' }))[1].xDir).toEqual([-1, 0, 0]);
      expect((await planes({ ...hand, start_angle: '90 deg' }))[1].xDir).toEqual([0, 0, -1]);
      expect((await planes({ ...hand, start_angle: '-90 deg' }))[1].xDir).toEqual([0, 0, 1]);
      // the helix's own plane does not turn: the start angle is the helix's
      expect((await planes({ ...hand, start_angle: '90 deg' }))[0]).toEqual((await planes({ ...hand }))[0]);
    }
  });
  it('a whole number of turns imports byte for byte as start angle 0', async () => {
    const part = async (o: object) => JSON.stringify((await importSolidcraftDocument(coilDoc(o), 'c')).part!.features.map((f: any) => (f.type === 'helix' ? { ...f, startAngle: 0 } : f)));
    const zero = await part({});
    expect(await part({ start_angle: '360 deg' })).toBe(zero);
    expect(await part({ start_angle: '1440 deg' })).toBe(zero);
    expect(await part({ start_angle: '-720 deg' })).toBe(zero);
  });
});

const feats = (r: { part?: { features: unknown[] } | null }) => r.part!.features as Array<Record<string, any>>;

describe('surface loft, surface revolve and thicken', () => {
  it('a surface loft becomes a loft sheet, and the thicken of it joins the plate on the side their app grows it', async () => {
    const r = await importSolidcraftDocument(loftWallDoc(), 'cone');
    expect(r.rows.map((x) => `${x.type}:${x.status}`)).toEqual(['box:converted', 'sketch:converted', 'sketch:converted', 'surface_loft:converted', 'thicken:converted']);
    expect(r.geometryComplete).toBe(true);
    const loft = feats(r).find((x) => x.type === 'loft')!;
    expect(loft).toMatchObject({ op: 'add', surface: true, name: 'Loft' });
    expect(loft.sketches).toHaveLength(2);
    // a loft saved before `faced` grows into the cone; ours faces in when it runs against the first section's normal (from z 18 down to z 3)
    expect(feats(r).find((x) => x.type === 'thicken')).toMatchObject({ surface: loft.id, thickness: 3, side: 'front' });
    expect(r.rows.find((x) => x.type === 'thicken')!.notes ?? []).toEqual([]);
    const side = async (loftOver: Record<string, unknown>, wallOver: Record<string, unknown> = {}) => feats(await importSolidcraftDocument(loftWallDoc(loftOver, wallOver), 'cone')).find((x) => x.type === 'thicken')!.side;
    expect(await side({ sections: [{ sketch: 3 }, { sketch: 2 }] })).toBe('back');   // the other order: still into the cone, ours the other way round
    expect(await side({ faced: true })).toBe('back');                                 // faced: the walls face out of the region
    expect(await side({}, { thickness: '-3' })).toBe('back');                         // a negative thickness grows against the normal
    expect(await side({}, { symmetric: true })).toBe('both');
  });
  it('a loft section that lists its curves takes just those, and what cannot be carried is reported', async () => {
    const sub = await importSolidcraftDocument(loftWallDoc({ sections: [{ sketch: 2, curves: ['c1'] }, { sketch: 3 }] }), 'cone');
    expect(sub.geometryComplete).toBe(true);
    const bad = async (loft: Record<string, unknown>, wall: Record<string, unknown> = {}) => (await importSolidcraftDocument(loftWallDoc(loft, wall), 'cone')).rows.filter((x) => x.status === 'unsupported').map((x) => x.reason);
    expect((await bad({ continuity: ['g1', 'g0'] }))[0]).toMatch(/tangent or curvature/);
    expect((await bad({ crown: [0.5, 0] }))[0]).toMatch(/crown/);
    expect((await bad({}, { operation: 'cut' }))[0]).toMatch(/does "cut"/);
  });
  it('a thicken that joins only some of the bodies is reported: the kernel thicken has no body filter', async () => {
    const d = loftWallDoc();
    d.features.splice(1, 0, { id: 9, name: 'Other', type: 'box', suppressed: false, corner: [100, 0, 0], length: '5', width: '5', height: '5', operation: 'new_body', body_names: ['Other'] } as never);
    const r = await importSolidcraftDocument(d, 'cone');
    expect(r.rows.find((x) => x.type === 'thicken')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/only some of the bodies/) });
  });
  it('a surface revolve becomes a revolved sheet; the thicken side follows `faced` and the profile direction', async () => {
    const side = async (line: [number, number, number, number], rev: Record<string, unknown> = {}) => {
      const r = await importSolidcraftDocument(revolveWallDoc(line, rev), 'turn');
      expect(r.geometryComplete, JSON.stringify(r.rows)).toBe(true);
      const f = feats(r);
      expect(f.find((x) => x.type === 'surfaceRevolve')).toMatchObject({ end: 'blind', angle: 360 });
      return f.find((x) => x.type === 'thicken')!.side;
    };
    // their XZ sketch: y is -Z. A line from (10, 0) up and in to (5, 15). Ours grows towards the axis ('front').
    expect(await side([10, 0, 5, -15], { faced: true })).toBe('front');   // direction x sketch normal points in
    expect(await side([5, -15, 10, 0], { faced: true })).toBe('back');    // the line the other way: out
    expect(await side([10, 0, 5, -15])).toBe('back');                     // saved before `faced`: away from the axis
    expect(await side([-10, 0, -5, -15], { faced: true })).toBe('back');  // the far side of the axis
  });
  it('a surface sweep is reported with what the kernel lacks', async () => {
    const d = revolveWallDoc([10, 0, 5, -15]);
    d.features[1] = { id: 2, name: 'Sw', type: 'surface_sweep', suppressed: false, sketch: 1, curves: ['l1'], path_sketch: 1, path: ['l1'], body_names: ['Skin'] } as never;
    const r = await importSolidcraftDocument(d, 'sw');
    expect(r.rows.find((x) => x.type === 'surface_sweep')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/surface sweep/) });
  });
});

describe('copies of bodies, cones, pipes, bounding solids', () => {
  const box = { id: 1, name: 'Box1', type: 'box', suppressed: false, corner: [-20, -15, 0], length: '40', width: '30', height: '10', operation: 'new_body', body_names: ['Base'] };
  const doc = (...more: unknown[]) => ({ format: 'solidcraft/76', units: 'mm', params: [], features: [box, ...more] });
  it('copies of a body are named as their app names them, "<body> (2)", "<body> (3)", so later features find them', async () => {
    const r = await importSolidcraftDocument(doc(
      { id: 2, name: 'Ring', type: 'pattern', suppressed: false, bodies: ['Base'], features: [], pattern: { type: 'circular', axis: [0, 0, 1], origin: [0, 0, 0], count: '3', angle: '360 deg' } },
      { id: 3, name: 'Gone', type: 'remove', suppressed: false, bodies: ['Base (3)'] }), 'p');
    expect(r.geometryComplete, JSON.stringify(r.rows)).toBe(true);
    expect(feats(r).filter((x) => x.type === 'moveBody').map((x) => x.body)).toEqual(['Base (2)', 'Base (3)']);
  });
  it('a rectangular pattern of bodies is a moved copy at each place of the grid; another way of setting it out is reported', async () => {
    const r = await importSolidcraftDocument(doc({ id: 2, name: 'Row', type: 'pattern', suppressed: false, bodies: ['Base'], features: [], body_names: ['Base (2)', 'Base (3)'], pattern: { type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '50' } }), 'p');
    expect(r.geometryComplete, JSON.stringify(r.rows)).toBe(true);
    expect(feats(r).filter((x) => x.type === 'moveBody').map((x) => [x.body, x.translate])).toEqual([['Base (2)', [50, 0, 0]], ['Base (3)', [100, 0, 0]]]);
    const odd = await importSolidcraftDocument(doc({ id: 2, name: 'Row', type: 'pattern', suppressed: false, bodies: ['Base'], features: [], pattern: { type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '50', alignment: 'center' } }), 'p');
    expect(odd.rows.find((x) => x.type === 'pattern')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/alignment/) });
  });
  it('a cone is its half section turned about its axis; a pipe is our pipe of half the diameter; a bounding solid is a box body', async () => {
    const cone = feats(await importSolidcraftDocument(doc({ id: 2, name: 'Cone1', type: 'cone', suppressed: false, base: [1, 2, 3], axis: [0, 0, 1], radius: '10', top_radius: '4', height: '20', operation: 'new_body', body_names: ['C'] }), 'p'));
    const rev = cone.find((x) => x.type === 'revolve')!;
    const sk = cone.find((x) => x.id === rev.sketch)!;
    expect(sk.points.filter((q: any) => q.id.startsWith('p')).map((q: any) => [q.x, q.y])).toEqual([[0, 0], [10, 0], [4, 20], [0, 20]]);
    expect(cone.find((x) => x.id === sk.plane.id)).toMatchObject({ mode: 'frame', origin: [1, 3, -2], yDir: [0, 1, 0] });
    const pipe = await importSolidcraftDocument({ format: 'solidcraft/76', units: 'mm', params: [], features: [
      { id: 1, name: 'Path', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XZ' }, sketch: { constraints: [], curves: [{ id: 'l1', type: 'line', a: 0, b: 1, construction: false }], points: [{ id: 'p1', pos: [0, 0], fixed: false }, { id: 'p2', pos: [0, -30], fixed: false }] } },
      { id: 2, name: 'Pipe1', type: 'pipe', suppressed: false, path_sketch: 1, path: ['l1'], diameter: '10', wall: '2', operation: 'new_body', body_names: ['Body1'] }] }, 'p');
    expect(feats(pipe).find((x) => x.type === 'pipe')).toMatchObject({ radius: 5, wall: 2 });
    const bound = await importSolidcraftDocument(doc({ id: 2, name: 'Box around', type: 'bounding_solid', suppressed: false, bodies: [], margin: '2', body_names: ['Bounding'] }), 'p');
    expect(bound.geometryComplete).toBe(true);
    expect(feats(bound).find((x) => x.type === 'boundingSolid')).toMatchObject({ op: 'newBody', body: 'Bounding', bodies: [{ body: 'Base' }], padding: 2 });
  });
  it('an elliptical dome is reported (the kernel builds the spherical one only); a draft needs the kernel to find its faces', async () => {
    const r = await importSolidcraftDocument(doc(
      { id: 2, name: 'Dome1', type: 'dome', suppressed: false, face: [0, 0, 10], height: '5' },
      { id: 3, name: 'Draft1', type: 'draft', suppressed: false, faces: [[20, 0, 5]], angle: '5', neutral: { type: 'origin', name: 'XY' }, pull: [0, 0, 1] }), 'p');
    expect(r.rows.find((x) => x.type === 'dome')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/elliptical dome/) });
    expect(r.rows.find((x) => x.type === 'draft')).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/kernel/) });
  });
});
