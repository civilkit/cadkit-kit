// Every choice the Surfaces tab editors offer, against the real kernel: each one changes the geometry the way its label says (area,
// bounding box, faces, a closed shell), and the ones the editors stopped offering are pinned here with the reason (panel audit, Dec 2026).
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { toViewSurfaces } from '@kit/viewdata';
import { fillReached } from './surfaceRules';
import { matchReadout } from './surfaceForms';

type W = Record<string, unknown>;
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const part = (features: W[]): PartDoc => ({ ...emptyPart('Surfaces'), features, seq: 99 }) as unknown as PartDoc;
// a 30 x 30 domed B-spline patch (the What's new fixture), and the chain of a matched, trimmed and knitted pair of sheets
const NK = JSON.parse(readFileSync(resolve(process.cwd(), 'tools/clips/new-kernel-features.doc.json'), 'utf8')).features as W[];
const dome = (): W => NK.find((f) => f.id === 'F1')!;
const sheetA: W = { type: 'surfacePatch', id: 'A', points: [[[-30, 0, 0], [-30, 7.5, 1], [-30, 15, 2], [-30, 22.5, 1], [-30, 30, 0]], [[-22.5, 0, 1], [-22.5, 7.5, 3], [-22.5, 15, 4], [-22.5, 22.5, 3], [-22.5, 30, 1]], [[-15, 0, 2], [-15, 7.5, 4], [-15, 15, 6], [-15, 22.5, 4], [-15, 30, 2]], [[-7.5, 0, 2], [-7.5, 7.5, 4], [-7.5, 15, 5], [-7.5, 22.5, 4], [-7.5, 30, 2]], [[0, 0, 1], [0, 7.5, 2], [0, 15, 3], [0, 22.5, 2], [0, 30, 1]]] };
const row = (x: number, z: number) => [0, 3.75, 7.5, 11.25, 15, 18.75, 22.5, 26.25, 30].map((y) => [x, y, z]);
const sheetB: W = { type: 'surfacePatch', id: 'B', points: [[3, 0.5], [6.75, 1.438], [10.5, 2.375], [14.25, 3.313], [18, 4.25], [21.75, 5.188], [25.5, 6.125], [29.25, 7.063], [33, 8]].map(([x, z]) => row(x, z)) };
const match = (extra: W = {}): W => ({ type: 'matchSurface', id: 'M', target: { faces: ['B.S.top'], at: [3, 15, 0.5] }, reference: { faces: ['A.S.top'], at: [0, 15, 2.5] }, continuity: 'G2', ...extra });
const rect = (id: string, x0: number, y0: number, x1: number, y1: number, plane: W = { kind: 'std', id: 'front' }): W => ({ type: 'sketch', id, plane,
  points: [{ id: 'a', x: x0, y: y0 }, { id: 'b', x: x1, y: y0 }, { id: 'c', x: x1, y: y1 }, { id: 'd', x: x0, y: y1 }],
  entities: [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([i, p, q]) => ({ type: 'line', id: i, p1: p, p2: q })), constraints: [] });
/** A 40 x 30 x 20 box with its top face deleted: an open shell whose rim is four edges at z = 20. */
const openBox = (): W[] => [rect('S1', 0, 0, 40, 30), { type: 'extrude', id: 'E', op: 'add', sketch: 'S1', end: 'blind', depth: 20 }, { type: 'deleteFace', id: 'D', faces: ['E.C1'], mode: 'delete' }];
const rim = [{ faces: ['E.S.e1'], at: [20, 0, 20] }, { faces: ['E.S.e2'], at: [40, 15, 20] }, { faces: ['E.S.e3'], at: [20, 30, 20] }, { faces: ['E.S.e4'], at: [0, 15, 20] }];

function area(p: ArrayLike<number>): number {
  let a = 0;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
    a += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return a;
}
/** Build the part; its errors, warnings, markers, solid volume and each surface body's face count, area (of the display mesh) and box. */
async function build(features: W[]) {
  // a stray sketch keeps a sheets-only part's view (and its markers) from being null
  const s = await Session.open(part([...features, rect('ZZ', 500, 500, 501, 501)])); sessions.push(s);
  const rep = await s.regenReport();
  const facts = await s.facts();
  const view = await s.bodyForView();
  const sheets = Object.fromEntries(toViewSurfaces(rep.surfaces).map((x) => [x.id, { faces: new Set(x.mesh.faceIds).size, area: area(x.mesh.positions), box: x.box! }]));
  const mass = facts.solids ? await s.massProps() : null;
  return {
    errors: rep.errors.map(([id, e]) => `${id}:${e.code}`), warnings: JSON.stringify(rep.warnings),
    sheets, solids: facts.solids, volume: mass?.volume ?? null, box: facts.box,
    marker: (id: string) => ((view?.markers ?? []) as Array<[string, W]>).find((m) => m[0] === id)?.[1] ?? null,
  };
}

describe('Surfaces tab options on the real kernel', { skip: !process.env.CK_WASM, timeout: 300000 }, () => {
  it('Extruded surface: Blind goes up by the depth, Flip goes down, Mid plane is centred (end values other than mid build Blind)', async () => {
    const chain: W = { type: 'sketch', id: 'L', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 30, y: 0 }, { id: 'c', x: 30, y: 20 }], entities: [{ type: 'line', id: 'l1', p1: 'a', p2: 'b' }, { type: 'line', id: 'l2', p1: 'b', p2: 'c' }], constraints: [] };
    const z = async (f: W) => { const b = await build([chain, { type: 'surfaceExtrude', id: 'X', sketch: 'L', depth: 10, ...f }]); expect(b.errors).toEqual([]); expect(b.sheets.X.area).toBeCloseTo(500, 3); return [b.sheets.X.box.min[2], b.sheets.X.box.max[2]]; };
    expect(await z({ end: 'blind' })).toEqual([0, 10]);
    expect(await z({ end: 'blind', flip: true })).toEqual([-10, 0]);
    expect(await z({ end: 'mid' })).toEqual([-5, 5]);
    expect(await z({ end: 'symmetric' })).toEqual([0, 10]);   // not offered: the kernel reads only mid
  });

  it('Revolved surface: a 90 degree turn of a 20 mm line at radius 10 has area pi r h / 2; Flip turns the other way, Mid plane is centred', async () => {
    const prof: W = { type: 'sketch', id: 'R', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: 10, y: 0 }, { id: 'b', x: 10, y: 20 }, { id: 'o', x: 0, y: 0 }, { id: 't', x: 0, y: 5 }], entities: [{ type: 'line', id: 'l1', p1: 'a', p2: 'b' }, { type: 'line', id: 'ax', p1: 'o', p2: 't', construction: true }], constraints: [] };
    const z = async (f: W) => { const b = await build([prof, { type: 'surfaceRevolve', id: 'V', sketch: 'R', axis: 'ax', angle: 90, ...f }]); expect(b.errors).toEqual([]); expect(b.sheets.V.area).toBeCloseTo((Math.PI * 10 * 20) / 2, 0); return [b.sheets.V.box.min[2], b.sheets.V.box.max[2]].map((v) => Math.round(v * 1000) / 1000 + 0); };
    const blind = await z({ end: 'blind' });
    const flip = await z({ end: 'blind', flip: true });
    expect(flip[0]).toBeCloseTo(-blind[1], 6);
    expect(flip[1]).toBeCloseTo(-blind[0], 6);
    const mid = await z({ end: 'mid' });
    expect(mid[0]).toBeCloseTo(-mid[1], 3);
    expect(mid[1]).toBeCloseTo(10 * Math.sin(Math.PI / 4), 2);
  });

  it('Fill: every Fairing and Guide strength builds the same patch and the kernel warns fillFairingIgnored (so the editor no longer offers them)', async () => {
    const edges = [{ faces: ['F1.S.top'], at: [0, 15, 2] }, { faces: ['F1.S.top'], at: [30, 15, 3] }, { faces: ['F1.S.top'], at: [15, 0, 2] }, { faces: ['F1.S.top'], at: [15, 30, 2] }];
    const areas: number[] = [];
    for (const fairing of ['meowNURBS', 'plate', 'curvature', 'variation']) for (const guideStrength of [0, 1]) {
      const b = await build([dome(), { type: 'fill', id: 'FL', edges, fairing, guideStrength }]);
      expect(b.errors).toEqual([]);
      expect(b.warnings).toContain('fillFairingIgnored');
      areas.push(b.sheets.FL.area);
    }
    expect(Math.max(...areas) - Math.min(...areas)).toBeLessThan(1e-6);
  });

  it('Fill: a single face closes the open box (G0) and refuses G1 (fillContinuityNotReached); N-sided G1 bulges, and its marker says it reached only G0', async () => {
    const single = await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, continuity: 'G0' }]);
    expect(single.sheets.FL.area).toBeCloseTo(1200, 3);
    expect((await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, continuity: 'G1' }])).errors).toEqual(['FL:fillContinuityNotReached']);
    const merged = await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, merge: true }]);
    expect(merged.solids).toBe(1);
    expect(merged.volume).toBeCloseTo(24000, 3);
    const n0 = await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, patch: 'nSided', continuity: 'G0' }]);
    expect(n0.sheets.FL.faces).toBe(4);
    expect(n0.sheets.FL.area).toBeCloseTo(1200, 3);
    const n1 = await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, patch: 'nSided', continuity: 'G1' }]);
    expect(n1.errors).toEqual([]);
    expect(n1.sheets.FL.box.max[2]).toBeGreaterThan(25);   // it turns up away from the vertical walls
    expect(fillReached(n1.marker('FL'))).toMatchObject({ asked: 'G1', reached: 'G0' });   // what the editor now shows
    expect((await build([...openBox(), { type: 'fill', id: 'FL', edges: rim, patch: 'nSided', continuity: 'G2' }])).errors).toEqual(['FL:fillContinuity']);
  });

  it('Extend: Distance lengthens a flat sheet; each Shape builds on a free-form sheet; up to a surface stops at the wall', async () => {
    const flat = [rect('S', 110, 60, 140, 80), { type: 'surfacePlanar', id: 'P', sketch: 'S' }];
    const by5 = await build([...flat, { type: 'extend', id: 'X', edges: [{ faces: ['P.P'], at: [140, 70, 0] }], distance: 5 }]);
    expect(by5.sheets.X.area).toBeCloseTo(700, 3);
    const wall = [{ type: 'plane', id: 'PW', mode: 'frame', origin: [150, 50, -10], xDir: [0, 1, 0], yDir: [0, 0, 1] }, rect('SW', 0, 0, 40, 20, { kind: 'feature', id: 'PW' }), { type: 'surfacePlanar', id: 'Wl', sketch: 'SW' }];
    const upTo = await build([...flat, ...wall, { type: 'extend', id: 'X', edges: [{ faces: ['P.P'], at: [140, 70, 0] }], end: 'surface', target: { id: 'Wl' } }]);
    expect(upTo.sheets.X.box.max[0]).toBeCloseTo(150, 6);   // not offered yet by the editor (see the findings)
    const base = (await build([dome()])).sheets.F1.area;
    for (const shape of ['same', 'linear', 'reflective']) {
      const b = await build([dome(), { type: 'extend', id: 'X', edges: [{ faces: ['F1.S.top'], at: [0, 15, 2] }], distance: 6, shape }]);
      expect(b.errors).toEqual([]);
      expect(b.sheets.X.box.min[0]).toBeLessThan(-5.5);
      expect(b.sheets.X.area).toBeGreaterThan(base + 150);
    }
    expect((await build([...flat, { type: 'extend', id: 'X', edges: [{ faces: ['P.P'], at: [140, 70, 0] }], distance: 5, shape: 'linear' }])).errors.length).toBe(1);   // free-form sheets only, as the note says
  });

  it('Offset surface: the distance, Other side, Keep the source; a free-form sheet is refused (offsetUnsupported)', async () => {
    const flat = [rect('S', 0, 0, 40, 30), { type: 'surfacePlanar', id: 'A', sketch: 'S' }];
    const up = await build([...flat, { type: 'surfaceOffset', id: 'O', surface: 'A', distance: 2 }]);
    expect(up.sheets.O.box.min[2]).toBeCloseTo(2, 6);
    expect(Object.keys(up.sheets).sort()).toEqual(['A', 'O']);
    const down = await build([...flat, { type: 'surfaceOffset', id: 'O', surface: 'A', distance: 2, flip: true }]);
    expect(down.sheets.O.box.min[2]).toBeCloseTo(-2, 6);
    const moved = await build([...flat, { type: 'surfaceOffset', id: 'O', surface: 'A', distance: 2, keep: false }]);
    expect(Object.keys(moved.sheets)).toEqual(['O']);
    const block = [rect('S', 0, 0, 40, 30), { type: 'extrude', id: 'E', op: 'add', sketch: 'S', end: 'blind', depth: 20 }];
    expect((await build([...block, { type: 'surfaceOffset', id: 'O', faces: ['E.C1'], distance: 3, flip: true }])).sheets.O.box.min[2]).toBeCloseTo(17, 6);
    expect((await build([dome(), { type: 'surfaceOffset', id: 'O', surface: 'F1', distance: 1 }])).errors).toEqual(['O:offsetUnsupported']);
  });

  it('Match surface: each continuity and each tangent mode reshape the target differently, and the marker says what was reached', async () => {
    const seen = new Set<string>();
    for (const continuity of ['G0', 'G1', 'G2', 'G3']) for (const tangentMode of ['keepParam', 'project']) {
      const b = await build([sheetA, sheetB, match({ continuity, tangentMode })]);
      expect(b.errors).toEqual([]);
      seen.add(b.sheets.M.area.toFixed(1));
      expect(matchReadout(b.marker('M'))).toMatchObject({ asked: continuity, reached: continuity, short: false });
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);   // G0 has no tangent to project, so its two modes may agree
    const rows3 = await build([sheetA, sheetB, match({ continuity: 'G1', scope: 3 })]);
    const rows5 = await build([sheetA, sheetB, match({ continuity: 'G1', scope: 5 })]);
    expect(Math.abs(rows3.sheets.M.area - rows5.sheets.M.area)).toBeGreaterThan(0.5);
  });

  it('Trim surface: a plane keeps one side or the other; a tool surface trims, and Trim both surfaces joins the two trimmed pieces', async () => {
    const big = [rect('S', -20, -10, 40, 30), { type: 'surfacePlanar', id: 'A', sketch: 'S' }];
    const keep = await build([...big, { type: 'trimSurface', id: 'T', surface: 'A', plane: { kind: 'std', id: 'right' } }]);
    expect(keep.sheets.T.area).toBeCloseTo(1600, 3);
    const other = await build([...big, { type: 'trimSurface', id: 'T', surface: 'A', plane: { kind: 'std', id: 'right' }, flip: true }]);
    expect(other.sheets.T.area).toBeCloseTo(800, 3);
    // with a plane, mutual trims nothing more: the same area, only split into two faces (so the editor offers it with a tool surface only)
    const planeMutual = await build([...big, { type: 'trimSurface', id: 'T', surface: 'A', plane: { kind: 'std', id: 'right' }, mutual: true }]);
    expect(planeMutual.sheets.T.area).toBeCloseTo(1600, 3);
    const tool: W = { type: 'surfacePatch', id: 'K', degree: 3, points: [[[23.748, -5, -10], [24.193, -5, 0], [23.748, -5, 10], [22.908, -5, 20], [22.608, -5, 30]], [[24.962, 5, -10], [25.407, 5, 0], [24.962, 5, 10], [24.122, 5, 20], [23.822, 5, 30]], [[25.778, 15, -10], [26.223, 15, 0], [25.778, 15, 10], [24.938, 15, 20], [24.638, 15, 30]], [[25.662, 25, -10], [26.107, 25, 0], [25.662, 25, 10], [24.822, 25, 20], [24.522, 25, 30]], [[24.689, 35, -10], [25.135, 35, 0], [24.689, 35, 10], [23.849, 35, 20], [23.549, 35, 30]]] };
    const a = await build([sheetB, tool, { type: 'trimSurface', id: 'T', surface: 'B', toolSurface: 'K' }]);
    const b = await build([sheetB, tool, { type: 'trimSurface', id: 'T', surface: 'B', toolSurface: 'K', flip: true }]);
    expect(a.sheets.T.area + b.sheets.T.area).toBeCloseTo(927.7, 0);   // the two sides make up the whole sheet
    const both = await build([sheetB, tool, { type: 'trimSurface', id: 'T', surface: 'B', toolSurface: 'K', mutual: true }]);
    expect(both.sheets.K).toBeUndefined();
    expect(both.sheets.T.faces).toBe(2);
  });

  it('Knit: Make a solid turns a closed set of sheets into a solid of the enclosed volume; open sheets are refused knitNotClosed', async () => {
    const lid = [{ type: 'plane', id: 'PL', mode: 'frame', origin: [0, 0, 20], xDir: [1, 0, 0], yDir: [0, 1, 0] }, rect('S2', 0, 0, 40, 30, { kind: 'feature', id: 'PL' }), { type: 'surfacePlanar', id: 'L', sketch: 'S2' }];
    const shell = await build([...openBox(), ...lid, { type: 'knit', id: 'K', surfaces: ['D', 'L'] }]);
    expect(shell.solids).toBe(0);
    expect(shell.sheets.K.faces).toBe(6);
    const solid = await build([...openBox(), ...lid, { type: 'knit', id: 'K', surfaces: ['D', 'L'], solid: true }]);
    expect(solid.solids).toBe(1);
    expect(solid.volume).toBeCloseTo(24000, 3);
    expect((await build([sheetA, sheetB, { type: 'knit', id: 'K', surfaces: ['A', 'B'], solid: true }])).errors).toEqual(['K:knitNotClosed']);
  });

  it('Thicken: Front, Back and Both put the wall on that side of a flat sheet', async () => {
    const flat = [rect('S', 0, 0, 40, 30), { type: 'surfacePlanar', id: 'A', sketch: 'S' }];
    const z = async (side: string) => { const b = await build([...flat, { type: 'thicken', id: 'T', surface: 'A', thickness: 2, side }]); expect(b.volume).toBeCloseTo(2400, 3); return [b.box!.min[2], b.box!.max[2]]; };
    expect(await z('front')).toEqual([0, 2]);
    expect(await z('back')).toEqual([-2, 0]);
    expect(await z('both')).toEqual([-1, 1]);
  });
});
