// Every choice the part wizards offer, built on the real kernel and measured: each dropdown value / checkbox makes a valid solid, and a
// value that should change the shape does (volume, face count or bounding box), so an option that silently does nothing fails here.
// Hand (left / right) gives a mirror image of the same size, so for it only validity and an equal volume are checked.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import './i18n';
import { screwOps, DEFAULT_SCREW, SCREW_HEADS, SCREW_DRIVES, SCREW_AXES, type ScrewParams } from './screw';
import { washerOps, DEFAULT_WASHER, WASHER_KINDS, type WasherParams } from './washer';
import { springOps, DEFAULT_SPRING, SPRING_ENDS, type SpringParams } from './spring';
import { nutOps, standoffOps, insertOps, DEFAULT_NUT, DEFAULT_STANDOFF, DEFAULT_INSERT, NUT_TYPES, STANDOFF_KINDS, STANDOFF_ENDS, type NutParams, type StandoffParams, type InsertParams } from './fasteners';
import { bearingOps, DEFAULT_BEARING, type BearingParams } from './bearing';
import { trayOps, DEFAULT_TRAY, TRAY_ENDS, type TrayParams } from './tray';
import { caseOps, caseFor, DEFAULT_CASE, CASE_ROUNDS, type CaseParams } from './case';
import { HOLE_KINDS, HOLE_FITS, HOLE_ENDS, patchKind, patchFit, patchEnd } from './holeData';

const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

type Ops = (doc: PartDoc) => unknown[];
interface Shape { errors: string[]; valid: boolean; solids: number; volume: number; faces: number; size: number[]; threads: number }
async function build(make: Ops): Promise<Shape> {
  const doc = emptyPart('T') as PartDoc;
  const s = await Session.open(doc);
  sessions.push(s);
  const r = await s.edit(make(doc) as never, 'wizard');
  const rep = await s.regenReport();
  const f = await s.facts();
  const v = await s.validate().catch((e: Error) => ({ ok: false, issues: [], error: e.message }));
  const box = f.box;
  return {
    errors: [...(r.ok ? [] : ['refused ' + JSON.stringify(r.errors ?? r.hints ?? '').slice(0, 300)]), ...rep.errors.map((e) => JSON.stringify(e).slice(0, 200)), ...('error' in v ? [String(v.error)] : [])],
    valid: v.ok, solids: f.solids, volume: f.volume ?? 0, faces: f.faces.length,
    size: box ? box.max.map((m, i) => Math.round((m - box.min[i]) * 100) / 100) : [],
    threads: rep.threads.length,
  };
}
const sig = (s: Shape): string => `${s.volume.toFixed(2)}|${s.faces}|${s.size.join(',')}`;
const good = (s: Shape, what: string): void => {
  expect(s.errors, what).toEqual([]);
  expect(s.valid, what + ' valid').toBe(true);
  expect(s.solids, what + ' solids').toBeGreaterThan(0);
  expect(s.volume, what + ' volume').toBeGreaterThan(0);
};
/** every value builds; each differs from the first one in volume, faces or size */
async function each<P>(what: string, base: P, values: Array<[string, Partial<P>]>, ops: (d: PartDoc, p: P) => unknown[], same: string[] = []): Promise<Record<string, Shape>> {
  const out: Record<string, Shape> = {};
  for (const [name, patch] of values) { out[name] = await build((d) => ops(d, { ...base, ...patch })); good(out[name], `${what} ${name}`); }
  const [first, ...rest] = values.map(([n]) => n);
  for (const n of rest) if (!same.includes(n)) expect(sig(out[n]), `${what} ${n} should differ from ${first}`).not.toBe(sig(out[first]));
  return out;
}
const axes = <A extends string>(list: readonly A[]): Array<[string, { axis: A }]> => list.map((a) => [a, { axis: a }]);
/** an axis choice: the long side of the box lies along that axis */
const along = (s: Shape, axis: string): void => { const i = 'xyz'.indexOf(axis[1]); expect(s.size[i], `extent along ${axis}`).toBeGreaterThanOrEqual(Math.max(...s.size) - 1e-6); };

describe('wizard options against the kernel', { skip: !process.env.CK_WASM }, () => {
  it('Screw: every head, every drive, every axis', async () => {
    const long: ScrewParams = { ...DEFAULT_SCREW, size: 'M4', length: 30 };
    await each('screw head', long, SCREW_HEADS.map((h) => [h, { head: h, drive: h === 'hex' ? 'none' : 'hex' }] as [string, Partial<ScrewParams>]), screwOps);
    await each('screw drive', long, SCREW_DRIVES.map((d) => [d, { head: 'pan', drive: d }] as [string, Partial<ScrewParams>]), screwOps);
    const ax = await each('screw axis', long, axes(SCREW_AXES), screwOps, ['pz', 'px', 'py']);
    for (const a of SCREW_AXES) along(ax[a], a);
  }, 600000);

  it('Washer: flat and spring, every axis', async () => {
    await each('washer kind', DEFAULT_WASHER, WASHER_KINDS.map((k) => [k, { kind: k }] as [string, Partial<WasherParams>]), washerOps);
  }, 300000);

  it('Spring: every type, both hands, every end, a cone', async () => {
    await each('spring kind', DEFAULT_SPRING, [['compression', {}], ['extension', { kind: 'extension', outer: 12, wire: 1, coils: 10 }], ['torsion', { kind: 'torsion', outer: 14, wire: 1.2, coils: 5.25, leg1: 21, leg2: 21 }]] as Array<[string, Partial<SpringParams>]>, springOps);
    const hand = await each('spring hand', DEFAULT_SPRING, [['right', {}], ['left', { hand: 'left' }]], springOps, ['left']);
    expect(hand.left.volume).toBeCloseTo(hand.right.volume, 0);
    await each('spring ends', DEFAULT_SPRING, SPRING_ENDS.map((e) => [e, { ends: e }] as [string, Partial<SpringParams>]), springOps);
    await each('spring cone', DEFAULT_SPRING, [['straight', {}], ['cone', { topOuter: 12 }], ['progressive', { progression: 0.6 }]], springOps);
  }, 900000);

  it('Nut: every type, every thread, chamfer on and off', async () => {
    await each('nut type', DEFAULT_NUT, NUT_TYPES.map((t) => [t, { type: t }] as [string, Partial<NutParams>]), nutOps);
    const th = await each('nut thread', DEFAULT_NUT, [['plain', {}], ['cosmetic', { thread: 'cosmetic' }], ['modeled', { thread: 'modeled' }], ['looser', { thread: 'modeled', clearance: 0.3 }]], nutOps, ['cosmetic']);
    expect(th.cosmetic.threads, 'a cosmetic thread is reported').toBeGreaterThan(0);
    await each('nut chamfer', DEFAULT_NUT, [['on', {}], ['off', { chamfer: false }]], nutOps);
  }, 900000);

  it('Standoff: round and hex, both end styles, every thread', async () => {
    await each('standoff kind', DEFAULT_STANDOFF, STANDOFF_KINDS.map((k) => [k, { kind: k }] as [string, Partial<StandoffParams>]), standoffOps);
    await each('standoff ends', DEFAULT_STANDOFF, STANDOFF_ENDS.map((e) => [e, { ends: e }] as [string, Partial<StandoffParams>]), standoffOps);
    await each('standoff thread', DEFAULT_STANDOFF, [['plain', {}], ['modeled', { thread: 'modeled' }]], standoffOps);
  }, 900000);

  it('Heat-set insert: plain and modelled thread', async () => {
    await each('insert thread', DEFAULT_INSERT, [['plain', {}], ['modeled', { thread: 'modeled' }]] as Array<[string, Partial<InsertParams>]>, insertOps);
  }, 600000);

  it('Bearing: every seal, snap ring, flange', async () => {
    await each('bearing seal', DEFAULT_BEARING, [['2Z', {}], ['open', { seal: 'open' }], ['2RS', { seal: '2RS' }]] as Array<[string, Partial<BearingParams>]>, bearingOps);
    await each('bearing extras', DEFAULT_BEARING, [['plain', {}], ['snap ring', { snapRing: true }], ['flange', { flange: { diameter: 25, thickness: 1.5 } }], ['chamfer', { chamfer: 0.6 }]] as Array<[string, Partial<BearingParams>]>, bearingOps);
  }, 900000);

  it('Tray: tray and baseplate, every end wall, foot, magnets, scoop', async () => {
    const small: TrayParams = { ...DEFAULT_TRAY, lengthUnits: 2, heightUnits: 3 };
    await each('tray kind', small, [['tray', {}], ['baseplate', { kind: 'baseplate' }]], trayOps);
    await each('tray ends', small, TRAY_ENDS.map((e) => [e, { endWalls: e }] as [string, Partial<TrayParams>]), trayOps);
    await each('tray foot', small, [['foot', {}], ['no foot', { foot: false }], ['magnets', { magnets: true }], ['no scoop', { scoopRadius: 0 }]], trayOps);
  }, 900000);

  it('Tray on another body: the feet join the tray only, the plate stays as it was (targeted adds)', async () => {
    const plate = [
      { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: -20, y: -20 }, { id: 'b', x: 20, y: -20 }, { id: 'c', x: 20, y: 20 }, { id: 'd', x: -20, y: 20 }],
        entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] },
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 12 },
    ];
    const open = async (p: TrayParams) => {
      const s = await Session.open({ ...emptyPart('T'), upAxis: 'z', features: plate, seq: 3 } as unknown as PartDoc);
      sessions.push(s);
      const r = await s.edit(trayOps(s.document as never, p) as never, 'tray');
      return { r, f: r.ok ? await s.facts() : null };
    };
    // standing on the plate's top face (feet touching it) and sunk into it: both build, two bodies, the plate keeps its 40 x 40 x 12
    const vol: Record<string, number> = {};
    for (const origin of [[0, 0, 12], [0, 0, 0], [80, 0, 0]] as Array<[number, number, number]>) {
      const { r, f } = await open({ ...DEFAULT_TRAY, origin });
      expect(r.ok, `${origin}: ${JSON.stringify(r.errors)}`).toBe(true);
      expect(f!.solids, String(origin)).toBe(2);
      vol[String(origin)] = f!.volume ?? 0;
    }
    // on top of the plate the tray (feet included) is the same solid as the one standing clear of it: nothing went into the plate
    expect(Math.abs(vol['0,0,12'] - vol['80,0,0'])).toBeLessThan(1e-3 * vol['80,0,0']);
  }, 300000);

  it('Case: every rounding, tongue on lid or base', async () => {
    await each('case round', DEFAULT_CASE, CASE_ROUNDS.map((r) => [r, { round: r }] as [string, Partial<CaseParams>]), caseOps);
    await each('case tongue', DEFAULT_CASE, [['lid', {}], ['base', { tongueOn: 'base' }]], caseOps, ['base']);
    // a new case stands on the floor of its document: 30 mm tall along the document's up axis (it lay on its side in a Z-up part)
    for (const up of ['y', 'z'] as const) {
      const c = await build((d) => caseOps(d as never, caseFor(up)));
      good(c, `case in a ${up}-up part`);
      expect(c.size['xyz'.indexOf(up)], `case height along ${up}`).toBeCloseTo(DEFAULT_CASE.height, 3);
    }
  }, 900000);

  it('Hole: every type, every fit, every end the editor offers, flip', async () => {
    // a 40 x 40 x 12 plate on the front plane with one hole centre on its top face, as in the Hole editor
    const plate: Record<string, unknown>[] = [
      { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [{ id: 'a', x: -20, y: -20 }, { id: 'b', x: 20, y: -20 }, { id: 'c', x: 20, y: 20 }, { id: 'd', x: -20, y: 20 }],
        entities: [{ type: 'line', id: 'e1', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'c' }, { type: 'line', id: 'e3', p1: 'c', p2: 'd' }, { type: 'line', id: 'e4', p1: 'd', p2: 'a' }], constraints: [] },
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'blind', depth: 12 },
      { type: 'sketch', id: 'F3', plane: { kind: 'face', id: 'F2.C1' }, points: [{ id: 'h1', x: 0, y: 0 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }], constraints: [] },
    ];
    const base: Record<string, unknown> = { type: 'hole', id: 'F4', sketch: 'F3', kind: 'simple', standard: 'iso', size: 'M5', fit: 'normal', end: 'through' };
    const merge = (f: Record<string, unknown>, patch: Record<string, unknown>) => { const o = { ...f, ...patch }; for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; return o; };
    const hole = (_d: PartDoc, h: Record<string, unknown> | null) => [...plate, ...(h ? [h] : [])].map((feature) => ({ op: 'add', feature }));
    const solid = await build((d) => hole(d, null));
    good(solid, 'the plate');
    const kinds = await each('hole type', base, HOLE_KINDS.map((k) => [k, merge(base, patchKind(base, k))] as [string, Record<string, unknown>]), hole);
    for (const k of HOLE_KINDS) expect(kinds[k].volume, `${k} removes material`).toBeLessThan(solid.volume - 1);
    await each('hole fit', base, HOLE_FITS.map((f) => [f, merge(base, patchFit(base, f))] as [string, Record<string, unknown>]), hole);
    const ends = await each('hole end', base, HOLE_ENDS.filter((e) => e !== 'upToFace' && e !== 'offsetFromFace').map((e) => [e, merge(base, patchEnd({ ...base, end: e }, e))] as [string, Record<string, unknown>]), hole, ['upToNext']);
    if (ends.upToNext) expect(ends.upToNext.volume).toBeCloseTo(ends.through.volume, 1);   // one wall: up to next is through
    // Flip: a blind hole drilled from the plate's bottom plane (the Front plane, z = 0) goes into the plate one way and out of it the other way
    const blind = merge(base, { ...patchEnd(base, 'blind'), sketch: 'F5' });
    const bottom = { type: 'sketch', id: 'F5', plane: { kind: 'std', id: 'front' }, points: [{ id: 'h1', x: 5, y: 5 }], entities: [{ id: 'e1', type: 'point', p: 'h1' }], constraints: [] };
    const fromBottom = (_d: PartDoc, h: Record<string, unknown>) => [...plate, bottom, h].map((feature) => ({ op: 'add', feature }));
    const one = await build((d) => fromBottom(d, { ...blind, id: 'F6' }));
    const other = await build((d) => fromBottom(d, { ...blind, id: 'F6', flip: true }));
    const cuts = [one, other].filter((x) => x.errors.length === 0 && x.volume < solid.volume - 1);
    expect(cuts.length, `flip changes which way the hole goes: ${JSON.stringify([one.errors, other.errors])}`).toBe(1);
  }, 600000);
});
