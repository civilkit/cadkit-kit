import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { importSolidcraft, importSolidcraftDocument, type ScPart } from './import';
import { kernelResolvers } from './kernelResolvers';
import { loftWallDoc, revolveWallDoc } from './fixtures';

// Sample files are read from the corpus folder next to the kit (cadkit/corpus/solidcraft); they are not part of this repository.
const CORPUS = join(process.cwd(), '..', 'corpus', 'solidcraft');
const have = existsSync(CORPUS);
const FILES: Record<string, string> = { 'slot-fillet-no-fillet': 'from-app/slot-fillet-no-fillet', 'sample-plate': 'from-app/Sample Plate', 'old-format-box-fillet-hole': 'm0-box-fillet-hole' };
const fixture = (n: string) => new Uint8Array(readFileSync(join(CORPUS, `${FILES[n] ?? n}.solidcraft`)));
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (part: ScPart) => { const s = await Session.open(part as unknown as PartDoc); sessions.push(s); return s; };
const { resolver, faceResolver, rimResolver, axisFaceResolver } = kernelResolvers(open);

/** A plate (their box, corner at the origin) with plastic features standing on its top face (z = height), as their own tests build them. */
const plateDoc = (feats: unknown[], plate = [60, 60, 3]) => ({
  format: 'solidcraft/30', units: 'mm', params: [],
  features: [{ id: 1, name: 'Plate', type: 'box', suppressed: false, corner: [0, 0, 0], length: plate[0], width: plate[1], height: plate[2], operation: 'new_body' }, ...feats],
});
const volumeOf = async (doc: Parameters<typeof importSolidcraftDocument>[0], opts: Parameters<typeof importSolidcraftDocument>[2] = {}) => {
  const r = await importSolidcraftDocument(doc, 'p', opts);
  const s = await open(r.part!);
  const rep = await s.verify();
  return { r, errors: rep.regen.errors, volume: (await s.facts()).volume! };
};

describe('lettering', { skip: !process.env.CK_WASM || !have, timeout: 120_000 }, () => {
  it('pi-case-0.8: the "Pi 4" engraving becomes a text entity cut 0.6 deep, and the whole file imports', async () => {
    const r = await importSolidcraft(fixture('pi-case-0.8'), 'pi', { resolver, faceResolver, rimResolver });
    expect(r.geometryComplete, JSON.stringify(r.rows.filter((x) => x.status !== 'converted'))).toBe(true);
    const s = await open(r.part!);
    const rep = await s.verify();
    expect(rep.regen.errors).toEqual([]);
    // the body without the engraving is 28862.47 mm3; the ink of 16.3 x 6.25 mm lettering at 0.6 deep takes a small part of 61 mm3
    const v = (await s.facts()).volume!;
    expect(v).toBeLessThan(28862.47 - 5); expect(v).toBeGreaterThan(28862.47 - 61);
  });
});

describe('lip and groove on a shelled box (the numbers of their own test)', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  // 80 x 50 x 30 box, the top face opened and the walls 2 thick: the rim is a 2 mm frame round a 76 x 46 opening
  const shelled = (extra: unknown[]) => ({
    format: 'solidcraft/30', units: 'mm', params: [],
    features: [
      { id: 1, name: 'Box', type: 'box', suppressed: false, corner: [0, 0, 0], length: 80, width: 50, height: 30, operation: 'new_body' },
      { id: 2, name: 'Shell', type: 'shell', suppressed: false, faces: [[40, 25, 30]], thickness: '2' },
      ...extra,
    ],
  });
  const lip = (over: Record<string, unknown>) => ({ id: 3, name: 'Lip', type: 'lip', suppressed: false, face: [1, 25, 30], width: '1', height: '2', ...over });
  const vol = async (extra: unknown[]) => {
    const r = await importSolidcraftDocument(shelled(extra), 'p', { faceResolver, rimResolver });
    const s = await open(r.part!);
    const rep = await s.verify();
    return { r, errors: rep.regen.errors, v: (await s.facts()).volume! };
  };
  it('a lip along the inner edge stands 2 high over a band 1 wide: (76 + 2)(46 + 2) - 76 * 46 = 248 square mm', async () => {
    const base = (await vol([])).v;
    const { r, errors, v } = await vol([lip({})]);
    expect(r.rows.map((x) => x.status), JSON.stringify(r.rows)).toEqual(['converted', 'converted', 'converted']); expect(errors).toEqual([]);
    expect(Math.abs((v - base) - 248 * 2) / (248 * 2)).toBeLessThan(1e-6);
  });
  it('a groove along the outer edge goes 2 deep over a band 1 wide: 80 * 50 - 78 * 48 = 256 square mm', async () => {
    const base = (await vol([])).v;
    const { errors, v } = await vol([lip({ groove: true, outside: true })]);
    expect(errors).toEqual([]);
    expect(Math.abs((base - v) - 256 * 2) / (256 * 2)).toBeLessThan(1e-6);
  });
  it('a face without an inner edge, a clearance gap and curved rims are reported', async () => {
    expect((await vol([lip({ face: [40, 25, 0] })])).r.rows[2].reason).toMatch(/no inner edge/);
    expect((await vol([lip({ gap: '0.1' })])).r.rows[2].reason).toMatch(/clearance/);
    expect((await importSolidcraftDocument(shelled([lip({})]), 'p')).rows[2].reason).toMatch(/needs the kernel/);
  });
});

describe('plastic features against the kernel (the volumes of their own tests)', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  const up = [0, 0, 1];
  const feat = (type: string, over: Record<string, unknown>) => ({ id: 2, name: type, type, suppressed: false, position: [30, 30, 3], direction: up, ...over });
  const close = (a: number, b: number, rel = 1e-6) => expect(Math.abs(a - b) / b).toBeLessThan(rel);
  it('boss: a cylinder with a hole of the same height', async () => {
    const { r, errors, volume } = await volumeOf(plateDoc([feat('boss', { diameter: 10, height: 12, hole_diameter: 4 })]));
    expect(r.geometryComplete, JSON.stringify(r.rows)).toBe(true); expect(errors).toEqual([]);
    close(volume, 10800 + Math.PI * 25 * 12 - Math.PI * 4 * 12, 1e-6);
    // a hole depth shorter than the boss, and a draft that narrows it
    const shallow = await volumeOf(plateDoc([feat('boss', { diameter: 10, height: 12, hole_diameter: 4, hole_depth: 5 })]));
    close(shallow.volume, 10800 + Math.PI * 25 * 12 - Math.PI * 4 * 5, 1e-6);
    const drafted = await volumeOf(plateDoc([feat('boss', { diameter: 10, height: 12, draft: '1 deg' })]));
    expect(drafted.volume).toBeGreaterThan(10800 + Math.PI * 25 * 10); expect(drafted.volume).toBeLessThan(10800 + Math.PI * 25 * 12);
    // fillet and ribs are reported, not guessed
    expect((await importSolidcraftDocument(plateDoc([feat('boss', { diameter: 10, height: 12, fillet: '2' })]), 'p')).rows[1].status).toBe('unsupported');
  });
  it('rest: rectangle, round, hollow and drafted pads', async () => {
    const rest = (over: Record<string, unknown>) => volumeOf(plateDoc([feat('rest', { height: 4, ...over })]));
    close((await rest({ width: 10, length: 20, along: [1, 0, 0] })).volume - 10800, 800);
    close((await rest({ width: 10 })).volume - 10800, Math.PI * 25 * 4, 1e-3);
    close((await rest({ width: 10, length: 20, thickness: 1 })).volume - 10800, 224);
    const a = Math.tan((2 * Math.PI) / 180);
    close((await rest({ width: 10, length: 20, draft: '2 deg' })).volume - 10800, 800 - a * 30 * 16 + (4 / 3) * a * a * 64);
    expect((await importSolidcraftDocument(plateDoc([feat('rest', { width: 4, height: 4, length: 4, thickness: 2 })]), 'p')).rows[1].status).toBe('unsupported');
  });
  it('snap fit: a rectangular arm and a triangular catch', async () => {
    const { r, errors, volume } = await volumeOf(plateDoc([feat('snap_fit', { position: [20, 20, 4], hook: [1, 0, 0], length: 15, thickness: 1.5, width: 6, catch_depth: 1, catch_length: 3 })], [40, 40, 4]));
    expect(r.geometryComplete, JSON.stringify(r.rows)).toBe(true); expect(errors).toEqual([]);
    close(volume - 6400, 1.5 * 15 * 6 + 0.5 * 1 * 3 * 6);
  });
});

describe('SolidCraft files against the kernel', { skip: !process.env.CK_WASM || !have }, () => {
  it('slot: a stadium extruded 14, cut by a 6 x 12 x 20 box; volume by hand 9768.816', async () => {
    const r = await importSolidcraft(fixture('slot-fillet-no-fillet'), 'slot');
    const f = await (await open(r.part!)).facts();
    // their YZ plane is x = +Y, y = +Z (their geometry source). Stadium area 25 * 19 + pi 9.5^2 along x, 14 deep. The box (x 3.5 to 9.5,
    // y -12 to 0, z -10 to 10, centred on the stadium's centre line) removes the half of the end cap with y < 0: pi 9.5^2 / 2, times 6
    expect(f.volume).toBeCloseTo((25 * 19 + Math.PI * 9.5 ** 2) * 14 - (Math.PI * 9.5 ** 2 / 2) * 6, 6);
  });
  it('sample plate: 80 x 50 x 8, R6 corners, two d8 holes, a d24 boss 14 high with a d12 bore through all; volume by hand 34793.84', async () => {
    const r = await importSolidcraft(fixture('sample-plate'), 'plate', { resolver, faceResolver });
    expect(r.geometryComplete).toBe(true);
    expect(r.summary).toMatchObject({ converted: 9, unsupported: 0 });
    const f = await (await open(r.part!)).facts();
    const plate = 80 * 50 - 4 * (1 - Math.PI / 4) * 36, holes = 2 * Math.PI * 16;
    const hand = (plate - holes) * 8 - Math.PI * 36 * 8 + Math.PI * (144 - 36) * 14;
    expect(f.volume).toBeCloseTo(hand, 4);
    // SolidCraft is Z-up and the kit is Y-up: the 80 x 50 plate lies in the XZ ground plane (their y runs along our -Z) and its 22 mm of
    // boss and bore stand up along Y
    expect(f.box?.min.map((v) => +v.toFixed(6))).toEqual([0, 0, -50]);
    expect(f.box?.max.map((v) => +v.toFixed(6))).toEqual([80, 22, 0]);
  });
  it('an older file (format solidcraft/1, bare JSON, extent without a convention): 40 x 30 x 20 box, R3 on one 20 mm edge, d10 hole through; volume by hand 22390.58', async () => {
    const r = await importSolidcraft(fixture('old-format-box-fillet-hole'), 'old', { resolver, faceResolver });
    expect(r.geometryComplete).toBe(true);
    expect(r.summary).toMatchObject({ converted: 5, unsupported: 0 });
    const f = await (await open(r.part!)).facts();
    expect(f.volume).toBeCloseTo(40 * 30 * 20 - (1 - Math.PI / 4) * 9 * 20 - Math.PI * 25 * 20, 4);
  });
  it('sample plate without a resolver: the plate, holes, boss and bore build, the fillet is a suppressed placeholder, no kernel error', async () => {
    const r = await importSolidcraft(fixture('sample-plate'), 'plate');
    const s = await open(r.part!);
    const rep = await s.verify();
    expect(rep.regen.errors).toEqual([]);
    expect(rep.validate?.ok).toBe(true);
    const f = await s.facts();
    expect(f.volume).toBeGreaterThan(34793.84);   // square corners: more material than the filleted plate
  });
});

describe('joints', { skip: !process.env.CK_WASM || !have, timeout: 120_000 }, () => {
  it('joints-hinge: the revolute joint becomes a hinge mate between the two pin cylinders and the saved pose is kept', async () => {
    const r = await importSolidcraft(fixture('joints-hinge'), 'hinge', { axisFaceResolver });
    const mates = r.part!.features.filter((f) => f.type === 'mate');
    expect(mates).toHaveLength(1);
    expect(mates[0]).toMatchObject({ kind: 'hinge' });
    expect(r.rows.find((x) => x.type === 'revolute joint')?.status).toBe('converted');
    const s = await open(r.part!);
    const rep = await s.verify();
    expect(rep.regen.errors).toEqual([]);
    const f = await s.facts();
    expect(f.volume!).toBeCloseTo(11221.24, 1);
    expect(f.box!.min[2]).toBeCloseTo(-37, 3); expect(f.box!.max[0]).toBeCloseTo(40, 3);
  });
});

describe('sheet metal', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  it('a contour flange is a bent sheet: 2.5 thick, inner bend radius 2.5, to the right of the path, as wide as its distance', async () => {
    const pts = [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'l1.start', pos: [0, 0] }, { id: 'l1.end', pos: [40, 0] }, { id: 'l2.end', pos: [40, -30] }, { id: 'l3.end', pos: [70, -30] }];
    const doc = {
      format: 'solidcraft/1', units: 'mm', params: [],
      features: [
        { id: 1, name: 'Contour', type: 'sketch', suppressed: false, plane: { type: 'custom', plane: { origin: [0, 0, 0], x_dir: [1, 0, 0], y_dir: [0, 0, -1] } },
          sketch: { points: pts, constraints: [], curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }] } },
        { id: 2, name: 'ContourFlange', type: 'sheet_contour', suppressed: false, sketch: 1, curves: ['l1', 'l2', 'l3'], distance: '50' },
      ],
    };
    const { r, errors, volume } = await volumeOf(doc);
    expect(r.geometryComplete).toBe(true);
    expect(errors).toEqual([]);
    expect(volume).toBeCloseTo(12097.62, 1);   // their evaluator saved 12097.48 for the sample (1e-5 apart)
  });
});

describe('circular pattern of features about an axis away from the origin', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('six pegs about their z through the plate centre (seed listed by id) build: plate + 6 pegs, no error', async () => {
    const peg = { id: 2, name: 'Peg', type: 'cylinder', suppressed: false, base: [80, 50, 3], axis: [0, 0, 1], radius: '3', height: '5', operation: 'join' };
    const ring = { id: 3, name: 'Pegs', type: 'pattern', suppressed: false, features: [2], pattern: { type: 'circular', axis: [0, 0, 1], origin: [50, 50, 0], count: '6', angle: '360 deg' } };
    const v = await volumeOf(plateDoc([peg, ring], [100, 100, 3]));
    expect(v.r.rows.map((x) => x.status)).toEqual(['converted', 'converted', 'converted']);
    expect((v.r.part!.features as Array<Record<string, any>>).find((x) => x.type === 'cpattern')!.axis).toEqual({ kind: 'axis', point: [50, 0, -50], dir: [0, 1, 0] });
    expect(v.errors).toEqual([]);
    expect(v.volume).toBeCloseTo(30000 + 6 * Math.PI * 9 * 5, 0);
  });
});

describe('circular pattern of a seed that joins or cuts a named body through a tool body (a vented brake disc)', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('36 vanes joined and 5 stud holes cut about the disc axis (their x through (-698, 0, 180)): volume and faces exact, no error, no tool body left', async () => {
    const plate = { id: 1, name: 'Plate', type: 'cylinder', suppressed: false, base: [-702, 0, 180], axis: [-1, 0, 0], radius: '180', height: '10', operation: 'new_body', body_names: ['Disc'] };
    const vane = { id: 2, name: 'Vane', type: 'box', suppressed: false, centred: true, corner: [-698, 0, 326], length: '10', width: '4', height: '64', operation: 'join', participants: ['Disc'] };
    const vanes = { id: 3, name: 'Vanes', type: 'pattern', suppressed: false, features: [2], pattern: { type: 'circular', axis: [1, 0, 0], origin: [-698, 0, 180], count: '36', angle: '360 deg' } };
    const hole = { id: 4, name: 'Hole', type: 'cylinder', suppressed: false, base: [-700, 0, 235], axis: [-1, 0, 0], radius: '7.6', height: '20', operation: 'cut', participants: ['Disc'] };
    const holes = { id: 5, name: 'Holes', type: 'pattern', suppressed: false, features: [4], pattern: { type: 'circular', axis: [1, 0, 0], origin: [-710, 0, 180], count: '5', angle: '360 deg' } };
    const v = await volumeOf({ format: 'solidcraft/63', units: 'mm', params: [], features: [plate, vane, vanes, hole, holes] });
    expect(v.r.rows.map((x) => x.status), JSON.stringify(v.r.rows)).toEqual(['converted', 'converted', 'converted', 'converted', 'converted']);
    expect(v.errors).toEqual([]);
    // each vane overlaps the plate by 1 mm of its 10 (2304 of 2560 mm3) and adds 5 faces; each hole goes through the 10 mm plate and adds 1
    expect(v.volume).toBeCloseTo(Math.PI * 180 * 180 * 10 + 36 * 2304 - 5 * Math.PI * 7.6 * 7.6 * 10, 3);
    const s = await open(v.r.part!);
    expect((await s.facts()).faces).toHaveLength(3 + 36 * 5 + 5);
  });
});

describe('an edge position stored a little off its edge', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('0.28 mm off the middle of one edge and far from the others: that edge; at a corner, where three edges are as near: reported', async () => {
    const ch = (at: number[]) => ({ id: 2, name: 'Ch', type: 'chamfer', suppressed: false, edges: [at], distance: '1' });
    const one = await volumeOf(plateDoc([ch([30, 0.2, 2.8])]), { resolver });
    expect(one.r.rows.map((x) => x.status), JSON.stringify(one.r.rows)).toEqual(['converted', 'converted']);
    expect(one.errors).toEqual([]);
    expect(one.volume).toBeCloseTo(10800 - 0.5 * 60, 3);
    const corner = await importSolidcraftDocument(plateDoc([ch([0.2, 0.2, 2.8])]), 'p', { resolver });
    expect(corner.rows[1]).toMatchObject({ status: 'unsupported', reason: expect.stringMatching(/edge was not found/) });
  });
});

describe('body transfer that moves its body', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('a quarter turn about their z then 100 along their x: the 10 x 10 x 5 box lands at x 90..100, volume kept, no error', async () => {
    const box = { id: 1, name: 'Box', type: 'box', suppressed: false, corner: [0, 0, 0], length: 10, width: 10, height: 5, operation: 'new_body', body_names: ['A'] };
    const transfer = { id: 2, name: 'Transfer', type: 'body_transfer', suppressed: false, component: 5, from: 0, to: 5, bodies: ['A'], transform: [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [100, 0, 0, 1]] };
    const r = await importSolidcraftDocument({ format: 'solidcraft/30', units: 'mm', params: [], features: [box, transfer], components: [{ id: 5, name: 'Arm' }],
      occurrences: [{ id: 9, name: 'Arm1', component: 5, transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]] }], assembly: { joints: [] } }, 'p');
    expect(r.rows.find((x) => x.name === 'Transfer')).toMatchObject({ status: 'converted' });
    const s = await open(r.part!);
    expect((await s.verify()).regen.errors).toEqual([]);
    const f = await s.facts();
    expect(f.volume!).toBeCloseTo(500, 3);
    // their (x, y, z) is our (x, z, -y): x 90..100, y 0..5, z -10..0
    expect(f.box!.min.map((x) => Math.round(x * 1000) / 1000)).toEqual([90, 0, -10]);
    expect(f.box!.max.map((x) => Math.round(x * 1000) / 1000)).toEqual([100, 5, 0]);
  });
});

describe('sphere', { skip: !process.env.CK_WASM, timeout: 60_000 }, () => {
  it('a sphere has the volume of 4/3 pi r^3, joined to a plate and as a body of its own', async () => {
    const ball = (over: Record<string, unknown>) => ({ id: 2, name: 'Ball', type: 'sphere', suppressed: false, center: [30, 30, 10], radius: '5', operation: 'new_body', ...over });
    const alone = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [ball({ center: [0, 0, 0] })] });
    expect(alone.errors).toEqual([]);
    expect(alone.volume).toBeCloseTo((4 / 3) * Math.PI * 125, 0);
    // clear of the plate: a second body, the plate keeps its 60 x 60 x 3
    const two = await volumeOf(plateDoc([ball({})]));
    expect(two.errors).toEqual([]);
    expect(two.volume).toBeCloseTo(10800 + (4 / 3) * Math.PI * 125, 0);
  });
});

describe('tilted sketch plane', { skip: !process.env.CK_WASM, timeout: 90_000 }, () => {
  // a 20 x 10 rectangle on a plane turned 30 degrees about their X axis, extruded 5 along its normal: 1000 mm3 whatever the tilt
  const tilt = (deg: number) => ({ origin: [0, 0, 0], x_dir: [1, 0, 0], y_dir: [0, Math.cos(deg * pi / 180), Math.sin(deg * pi / 180)] });
  const pi = Math.PI;
  const rect = (plane: unknown) => ({ id: 1, name: 'S', type: 'sketch', suppressed: false, plane: { type: 'custom', plane },
    sketch: { points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [20, 0] }, { id: 'p3', pos: [20, 10] }, { id: 'p4', pos: [0, 10] }],
      curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 'l2', type: 'line', a: 2, b: 3 }, { id: 'l3', type: 'line', a: 3, b: 4 }, { id: 'l4', type: 'line', a: 4, b: 1 }], constraints: [] } });
  const ext = { id: 2, name: 'E', type: 'extrude', suppressed: false, sketch: 1, profiles: { type: 'all' }, operation: 'new_body', extent: { convention: 'total_distance', direction: 'positive', distance: '5' } };
  it('a profile on a tilted plane extrudes along the plane normal', async () => {
    const out = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [rect(tilt(30)), ext] });
    expect(out.r.geometryComplete).toBe(true);
    expect(out.errors).toEqual([]);
    expect(out.volume).toBeCloseTo(1000, 3);
    // it stands 10 sin 30 + 5 cos 30 = 9.33 high (their Z is our Y)
    const s = await open(out.r.part!);
    const box = (await s.facts()).box!;
    expect(box.max[1] - box.min[1]).toBeCloseTo(10 * Math.sin(pi / 6) + 5 * Math.cos(pi / 6), 3);
  });
  it('the reverse direction and a plane that is flat but turned about its normal also come through', async () => {
    const back = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [rect(tilt(30)), { ...ext, extent: { convention: 'total_distance', direction: 'negative', distance: '5' } }] });
    expect(back.errors).toEqual([]);
    expect(back.volume).toBeCloseTo(1000, 3);
    const c = Math.cos(pi / 6), sn = Math.sin(pi / 6);
    const turned = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [rect({ origin: [0, 0, 0], x_dir: [c, sn, 0], y_dir: [-sn, c, 0] }), ext] });
    expect(turned.errors).toEqual([]);
    expect(turned.volume).toBeCloseTo(1000, 3);
  });
});

describe('cylinder along any axis', { skip: !process.env.CK_WASM, timeout: 90_000 }, () => {
  it('a cylinder along a slanted axis keeps its volume and leans the right way', async () => {
    const cyl = { id: 1, name: 'C', type: 'cylinder', suppressed: false, base: [0, 0, 0], axis: [1, 0, 1], radius: '3', height: '10', operation: 'new_body' };
    const out = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [cyl] });
    expect(out.r.geometryComplete, JSON.stringify(out.r.rows.filter((x) => x.status !== 'converted'))).toBe(true);
    expect(out.errors).toEqual([]);
    expect(out.volume).toBeCloseTo(Math.PI * 9 * 10, 2);
    // the far cap centre is 10 along (1,0,1)/sqrt2: their z is our y, so it reaches 7.07 + the cap's own lean (3 / sqrt2 = 2.12) high
    const box = (await (await open(out.r.part!)).facts()).box!;
    expect(box.max[1]).toBeCloseTo(10 / Math.SQRT2 + 3 / Math.SQRT2, 2);
    expect(box.min[1]).toBeCloseTo(-3 / Math.SQRT2, 2);
  });
});

describe('hole', { skip: !process.env.CK_WASM, timeout: 90_000 }, () => {
  // the shapes of tests/hole_matrix in their repository: a 40 x 30 x 20 block with the corner at the origin, holes by position and direction
  const block = { id: 1, name: 'B', type: 'box', suppressed: false, corner: [0, 0, 0], length: 40, width: 30, height: 20, operation: 'new_body' };
  const V = 40 * 30 * 20;
  const hole = (over: Record<string, unknown>) => ({ id: 3, name: 'Hole1', type: 'hole', suppressed: false, position: [20, 15, 20], direction: [0, 0, -1], diameter: '6', hole: { type: 'simple' }, ...over });
  const run = async (feats: unknown[]) => { const out = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [block, ...feats] }); return out; };
  const pi = Math.PI;
  it('a blind hole from the top and one from the bottom remove pi r^2 depth', async () => {
    const top = await run([hole({ depth: '10' })]);
    expect(top.errors).toEqual([]);
    expect(top.r.rows.filter((x) => x.status !== 'converted')).toEqual([]);
    expect(top.volume).toBeCloseTo(V - pi * 9 * 10, 1);
    const bottom = await run([hole({ position: [20, 15, 0], direction: [0, 0, 1], depth: '10' })]);
    expect(bottom.errors).toEqual([]);
    expect(bottom.volume).toBeCloseTo(V - pi * 9 * 10, 1);
  });
  it('a hole with no depth goes through; a hole in a side face goes along the side', async () => {
    const through = await run([hole({})]);
    expect(through.volume).toBeCloseTo(V - pi * 9 * 20, 1);
    const side = await run([hole({ position: [0, 15, 10], direction: [1, 0, 0], depth: '12' })]);
    expect(side.errors).toEqual([]);
    expect(side.volume).toBeCloseTo(V - pi * 9 * 12, 1);
    const back = await run([hole({ position: [40, 15, 10], direction: [-1, 0, 0], depth: '12' })]);
    expect(back.volume).toBeCloseTo(V - pi * 9 * 12, 1);
  });
  it('a counterbore and a countersink keep their steps and cone', async () => {
    const cb = await run([hole({ depth: '12', hole: { type: 'counterbore', cb_diameter: '10', cb_depth: '4' } })]);
    expect(cb.errors).toEqual([]);
    expect(cb.volume).toBeCloseTo(V - pi * (25 * 4 + 9 * 8), 1);
    const cs = await run([hole({ hole: { type: 'countersink', cs_diameter: '10', cs_angle: '90' } })]);
    expect(cs.errors).toEqual([]);
    expect(cs.volume).toBeCloseTo(V - (pi * 2 / 3) * 49 - pi * 9 * 18, 1);
  });
  it('holes at the points of a sketch are one hole each, and the references and thread are noted', async () => {
    const pts = { id: 2, name: 'P', type: 'sketch', suppressed: false, plane: { type: 'custom', plane: { origin: [0, 0, 20], x_dir: [1, 0, 0], y_dir: [0, 1, 0] } }, sketch: { curves: [], constraints: [], counters: { k: 0, l: 0, p: 3 }, points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'q0', pos: [10, 10], fixed: false }, { id: 'q1', pos: [30, 20], fixed: false }] } };
    const out = await run([pts, hole({ id: 4, position: [10, 10, 20], depth: '10', points: { sketch: 2, ids: ['q0', 'q1'] }, thread: 'M6x1', references: [{ edge: [0, 0, 20], distance: '10' }] })]);
    expect(out.errors).toEqual([]);
    expect(out.volume).toBeCloseTo(V - 2 * pi * 9 * 10, 1);
    const row = out.r.rows.find((x) => x.type === 'hole')!;
    expect(row.status).toBe('converted');
    expect(row.notes?.length).toBe(2);
  });
  it('a drilling direction that points out of the material is not corrected: the hole shows a cutNoEffect error', async () => {
    // files saved by 0.9.0 can carry such a direction (their engine drills toward the material anyway); we drill the way the file says
    const out = await run([hole({ position: [20, 15, 0], direction: [0, 0, -1], depth: '10' })]);
    expect(out.errors.map((e) => e[1].code)).toEqual(['cutNoEffect']);
    expect(out.volume).toBeCloseTo(V, 1);
  });
  it('a hole that goes up to a face is as deep as the face is far, and a cosmetic thread is skipped', async () => {
    const out = await run([hole({ to: [20, 15, 5] }), { id: 5, name: 'T', type: 'thread', suppressed: false, face: [0, 0, 0], designation: 'M6' }]);
    expect(out.r.rows.find((x) => x.type === 'hole')!.status).toBe('converted');
    expect(out.r.rows.find((x) => x.type === 'thread')!.status).toBe('skipped');
    expect(out.volume).toBeLessThan(V - 1);
  });
});

describe('sweep along a spline', { skip: !process.env.CK_WASM, timeout: 90_000 }, () => {
  // their path: a spline in the plane z = 0 of their world straight up through four points, 45 long; the section is a circle of radius 2 on the plane at its start
  const path = { id: 1, name: 'Path', type: 'sketch', suppressed: false, plane: { type: 'custom', plane: { origin: [0, 0, 0], x_dir: [1, 0, 0], y_dir: [0, 0, 1] } },
    sketch: { points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [0, 15] }, { id: 'p3', pos: [0, 30] }, { id: 'p4', pos: [0, 45] }], curves: [{ id: 's1', type: 'spline', degree: 3, pts: [1, 2, 3, 4] }], constraints: [] } };
  const section = { id: 2, name: 'Section', type: 'sketch', suppressed: false, plane: { type: 'custom', plane: { origin: [0, 0, 0], x_dir: [1, 0, 0], y_dir: [0, 1, 0] } },
    sketch: { points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'c1.center', pos: [0, 0] }], curves: [{ id: 'c1', type: 'circle', c: 1, r: 2 }], constraints: [] } };
  const sweep = { id: 3, name: 'Sweep1', type: 'sweep', suppressed: false, operation: 'new_body', path: ['s1'], path_sketch: 1, profiles: { type: 'all' }, sketch: 2 };
  it('a circle swept along a spline makes a tube about as long as the path', async () => {
    const out = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [path, section, sweep] });
    expect(out.r.rows.map((x) => x.status), JSON.stringify(out.r.rows)).toEqual(['converted', 'converted', 'converted']);
    expect(out.errors).toEqual([]);
    expect(out.volume).toBeCloseTo(Math.PI * 4 * 45, 0);   // pi r^2 x 45 = 565.5
    const box = (await (await open(out.r.part!)).facts()).box!;
    expect(box.max[1] - box.min[1]).toBeCloseTo(45, 3);    // their Z is our Y
  });
  it('a control-vertex spline path (control: true) sweeps too, and follows the B-spline, not the points', async () => {
    const cv = (pts: number[][]) => ({ ...path, sketch: { points: [{ id: 'origin', pos: [0, 0], fixed: true }, ...pts.map((pos, i) => ({ id: `p${i + 1}`, pos })), ], curves: [{ id: 's1', type: 'spline', control: true, degree: 3, pts: pts.map((_, i) => i + 1) }], constraints: [] } });
    const straight = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [cv([[0, 0], [0, 15], [0, 30], [0, 45]]), section, sweep] });
    expect(straight.r.rows.map((x) => x.status), JSON.stringify(straight.r.rows)).toEqual(['converted', 'converted', 'converted']);
    expect(straight.errors).toEqual([]);
    expect(straight.volume).toBeCloseTo(Math.PI * 4 * 45, 0);
    // the polygon bulges sideways but the curve only follows it, so the tube differs from the through-points one
    const bent = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [cv([[0, 0], [0, 20], [30, 35], [-30, 50], [0, 70]]), section, sweep] });
    expect(bent.errors).toEqual([]);
    const fitDoc = { ...cv([[0, 0], [0, 20], [30, 35], [-30, 50], [0, 70]]) };
    (fitDoc.sketch.curves[0] as Record<string, unknown>).control = false;
    const fit = await volumeOf({ format: 'solidcraft/30', units: 'mm', params: [], features: [fitDoc, section, sweep] });
    expect(bent.volume).toBeGreaterThan(Math.PI * 4 * 60);   // longer than the straight rise
    expect(bent.volume).not.toBeCloseTo(fit.volume, 0);
  });
});

describe('coil', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  // the numbers of SolidCraft's own coil tests: wire volume = section area x centre-line length (the helix is a little longer than 2 pi r N: within half a percent)
  const coil = (o: object) => ({ id: 1, name: 'Coil1', type: 'coil', suppressed: false, base: [0, 0, 0], axis: [0, 0, 1], operation: 'new_body', section: 'circular', ...o });
  const doc = (c: object) => ({ format: 'solidcraft/30', units: 'mm', params: [], features: [coil(c)] });
  it('a round wire: diameter 40, 2 turns, pitch 8, wire 4', async () => {
    const out = await volumeOf(doc({ diameter: '40', turns: '2', pitch: '8', section_size: '4' }));
    expect(out.r.rows.map((x) => x.status), JSON.stringify(out.r.rows)).toEqual(['converted']);
    expect(out.errors).toEqual([]);
    expect(Math.abs(out.volume - Math.PI * 4 * 2 * Math.PI * 20 * 2) / out.volume).toBeLessThan(5e-3);
    const box = (await (await open(out.r.part!)).facts()).box!;
    expect(box.max[1] - box.min[1]).toBeCloseTo(16 + 4, 1);   // 2 turns of pitch 8 plus the wire; their Z is our Y
  });
  it('a square wire outside the diameter, about their X axis, from height and turns', async () => {
    const out = await volumeOf(doc({ diameter: '40', turns: '1.5', pitch: '10', section: 'square', section_size: '2', section_position: 'outside', axis: [1, 0, 0] }));
    expect(out.errors).toEqual([]);
    expect(Math.abs(out.volume - 4 * 2 * Math.PI * 21 * 1.5) / out.volume).toBeLessThan(5e-3);
  });
  // one coil of a car spring made of half-turn coils, each starting where the last one ended (start angles 0, 180, 360 ...); a start of
  // 180 used to put the wire's section on the far side of the helix from its start and the sweep failed with sweepProfileNotNormal
  const spring = (o: object) => doc({ name: 'Spring L 2', axis: [0.21608299180634102, 0, 0.9763750000138373], base: [-434.665, 0, 440.565], diameter: '132', section_size: '14', turns: '0.485', pitch: '(13.774 mm) / (0.485)', ...o });
  it('a coil starting at 180, 540, 90 or -90 deg, of either hand, sweeps to the same valid solid as one starting at 0', async () => {
    const ref = await volumeOf(spring({ start_angle: '0 deg' }));
    expect(ref.errors).toEqual([]);
    const refArea = (await (await open(ref.r.part!)).massProps()).area!;
    expect(refArea).toBeGreaterThan(0);
    // the wire: area pi 7^2 along a centre line of 0.485 turns of radius 66 and pitch 28.4
    expect(Math.abs(ref.volume - Math.PI * 49 * 0.485 * Math.hypot(2 * Math.PI * 66, 28.4)) / ref.volume).toBeLessThan(5e-3);
    for (const start of ['180 deg', '540 deg', '90 deg', '-90 deg']) {
      for (const clockwise of [false, true]) {
        const out = await volumeOf(spring({ start_angle: start, clockwise }));
        expect(out.errors, `${start} ${clockwise}`).toEqual([]);
        expect(Math.abs(out.volume - ref.volume) / ref.volume, `${start} ${clockwise}`).toBeLessThan(1e-3);
        const s = await open(out.r.part!);
        expect(Math.abs((await s.massProps()).area! - refArea) / refArea, `${start} ${clockwise}`).toBeLessThan(1e-3);
        const val = await s.validate();
        expect(val.issues.filter((i: { code: string }) => i.code !== 'TESSELLATION_OPEN'), `${start} ${clockwise} ${JSON.stringify(val.issues)}`).toEqual([]);
      }
    }
  });
});

describe('scale', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  it('a cylinder stretched along its axis and a box stretched along their y, as in SELENE: volume times the factor, nothing else changes', async () => {
    const doc = {
      format: 'solidcraft/30', units: 'mm', params: [],
      features: [
        { id: 1, name: 'Shaft', type: 'cylinder', suppressed: false, axis: [0, 1, 0], base: [177, -17, 145], height: '34', radius: '3', operation: 'new_body', body_names: ['Shaft'] },
        { id: 2, name: 'Brace', type: 'box', suppressed: false, corner: [268.24, -5, 248.04], length: '8', width: '10', height: '8', operation: 'new_body', body_names: ['Brace'] },
        { id: 3, name: 'Scale1', type: 'scale', suppressed: false, bodies: ['Shaft'], factor: '1', factors: ['1', '1.088235294117647', '1'], origin: [177, 0, 165] },
        { id: 4, name: 'Scale2', type: 'scale', suppressed: false, bodies: ['Brace'], factor: '1', factors: ['1', '1.84', '1'], origin: [0, 0, 0] },
      ],
    };
    const { r, errors, volume } = await volumeOf(doc);
    expect(r.rows.filter((x) => x.status !== 'converted'), JSON.stringify(r.rows)).toEqual([]);
    expect(errors).toEqual([]);
    expect(volume).toBeCloseTo(Math.PI * 9 * 34 * 1.088235294117647 + 8 * 10 * 8 * 1.84, 3);
  });
});

describe('spline sketches', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  // a profile closed by a line and a spline: the fit spline passes through the points, the control spline only follows its polygon, so it bulges less
  const spline = (control: boolean) => ({
    format: 'solidcraft/30', units: 'mm', params: [],
    features: [
      { id: 1, name: 'S', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XY' },
        sketch: { points: [{ id: 'origin', pos: [0, 0], fixed: true }, { id: 'p1', pos: [0, 0] }, { id: 'p2', pos: [20, 0] }, { id: 'p3', pos: [15, 10] }, { id: 'p4', pos: [5, 10] }],
          curves: [{ id: 'l1', type: 'line', a: 1, b: 2 }, { id: 's1', type: 'spline', construction: false, control, degree: 3, pts: [2, 3, 4, 1] }], constraints: [] } },
      { id: 2, name: 'E', type: 'extrude', suppressed: false, sketch: 1, profiles: { type: 'all' }, operation: 'new_body', extent: { convention: 'total_distance', direction: 'positive', distance: '5' } },
    ],
  });
  it('a fit spline and a control-vertex spline both regenerate to a solid, the control one smaller than the fit one', async () => {
    const fit = await volumeOf(spline(false) as never), cv = await volumeOf(spline(true) as never);
    expect(fit.r.geometryComplete && cv.r.geometryComplete).toBe(true);
    expect(fit.errors).toEqual([]); expect(cv.errors).toEqual([]);
    expect(cv.volume).toBeGreaterThan(0);
    expect(cv.volume).toBeLessThan(fit.volume);
  });
});

describe('surface extrude and thicken of a closed spline', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  it('imports as a valid solid of about the wall volume, and quickly', async () => {
    const d = JSON.parse("{\"features\":[{\"id\":1,\"name\":\"Sketch1\",\"plane\":{\"name\":\"XY\",\"type\":\"origin\"},\"sketch\":{\"constraints\":[],\"counters\":{},\"curves\":[],\"points\":[{\"fixed\":true,\"id\":\"origin\",\"pos\":[0.0,0.0]}]},\"suppressed\":false,\"type\":\"sketch\"},{\"id\":2,\"name\":\"Sketch2\",\"plane\":{\"name\":\"XY\",\"type\":\"origin\"},\"sketch\":{\"constraints\":[],\"counters\":{\"p\":5,\"s\":1},\"curves\":[{\"construction\":false,\"degree\":3,\"id\":\"s1\",\"periodic\":true,\"pts\":[0,1,2,3,4,5,0],\"type\":\"spline\"}],\"points\":[{\"fixed\":true,\"id\":\"origin\",\"pos\":[0.0,0.0]},{\"fixed\":false,\"id\":\"p1\",\"pos\":[-25.0,18.5]},{\"fixed\":false,\"id\":\"p2\",\"pos\":[-52.0,0.0]},{\"fixed\":false,\"id\":\"p3\",\"pos\":[-67.5,19.0]},{\"fixed\":false,\"id\":\"p4\",\"pos\":[-35.0,35.0]},{\"fixed\":false,\"id\":\"p5\",\"pos\":[9.5,31.0]}]},\"suppressed\":false,\"type\":\"sketch\"},{\"body_names\":[\"Body1\"],\"extent\":{\"convention\":\"total_distance\",\"direction\":\"positive\",\"distance\":\"10 mm\"},\"id\":3,\"name\":\"SurfaceExtrude1\",\"param_names\":[\"d1\"],\"profiles\":{\"profiles\":[{\"holes\":[],\"outer\":[\"s1\"]}],\"type\":\"whole_boundaries\"},\"sketch\":2,\"suppressed\":false,\"type\":\"surface_extrude\"},{\"bodies\":[\"Body1\"],\"body_names\":[\"Body2\"],\"id\":4,\"name\":\"Thicken1\",\"operation\":\"new_body\",\"param_names\":[\"d2\"],\"suppressed\":false,\"symmetric\":false,\"thickness\":\"2 mm\",\"type\":\"thicken\"}],\"format\":\"solidcraft/57\",\"format_pending\":[\"extrude-to-object-keeps-picked-placements\",\"plane-at-angle-follows-named-axis\"],\"name\":\"test\",\"next_component_color_index\":0,\"next_id\":5,\"params\":[],\"reserved_body_names\":[\"Body1\",\"Body2\"],\"units\":\"mm\"}");
    const r = await importSolidcraftDocument(d, 'test', { resolver, faceResolver, rimResolver });
    expect(r.geometryComplete, JSON.stringify(r.rows.filter((x) => x.status !== 'converted'))).toBe(true);
    const t = Date.now();
    const s = await open(r.part!);
    const rep = await s.verify();
    expect(rep.regen.errors).toEqual([]);
    const v = (await s.facts()).volume!;
    // a 2 mm wall round a 10 mm high sheet whose outline is about 220 mm long
    expect(v).toBeGreaterThan(3500); expect(v).toBeLessThan(5500);
    // the solid itself is valid. Known kernel gap: one display-mesh edge of a thicken wall (F4.W2) is left open (TESSELLATION_OPEN, 1 edge), the only issue allowed here
    const val = await s.validate();
    expect(val.issues.filter((i: { code: string }) => i.code !== 'TESSELLATION_OPEN'), JSON.stringify(val.issues)).toEqual([]);
    expect(val.issues.length, JSON.stringify(val.issues)).toBeLessThanOrEqual(1);
    expect(Date.now() - t).toBeLessThan(30_000);
  });
});

// Volumes their own app gives for the same documents (measured in SolidCraft on these documents).
describe('surface loft and revolve, thickened; cones, pipes, drafts and copies of bodies', { skip: !process.env.CK_WASM, timeout: 120_000 }, () => {
  const near = (v: number, want: number) => expect(Math.abs(v - want) / want, `${v} against ${want}`).toBeLessThan(1e-6);
  it('the lofted cone wall on the plate: 15014.2883 mm3, as theirs (the plate is 9075)', async () => {
    const { r, errors, volume } = await volumeOf(loftWallDoc());
    expect(r.geometryComplete).toBe(true);
    expect(errors).toEqual([]);
    near(volume, 15014.288258561228);
  });
  it('the revolved cone wall grows on the side theirs does: in (697.9702) or out (792.2180)', async () => {
    for (const [line, rev, want] of [
      [[10, 0, 5, -15], { faced: true }, 697.9702301308612], [[5, -15, 10, 0], { faced: true }, 792.2180097385534],
      [[10, 0, 5, -15], {}, 792.2180097385531], [[-10, 0, -5, -15], { faced: true }, 792.2180097385556], [[5, 0, 10, -15], { faced: true }, 697.9702301308605],
    ] as Array<[[number, number, number, number], Record<string, unknown>, number]>) {
      const { errors, volume } = await volumeOf(revolveWallDoc(line, rev));
      expect(errors).toEqual([]);
      near(volume, want);
    }
  });
  it('a cone, a hollow pipe, a draft of a box face, a bounding box and a row of copies match their volumes', async () => {
    const box = { id: 1, name: 'Box1', type: 'box', suppressed: false, corner: [-20, -15, 0], length: '40', width: '30', height: '10', operation: 'new_body', body_names: ['Base'] };
    const doc = (...more: unknown[]) => ({ format: 'solidcraft/76', units: 'mm', params: [], features: [...more] });
    const cases: Array<[ReturnType<typeof doc>, number]> = [
      [doc({ id: 1, name: 'Cone1', type: 'cone', suppressed: false, base: [1, 2, 3], axis: [0, 0, 1], radius: '10', top_radius: '4', height: '20', operation: 'new_body', body_names: ['Body1'] }), 3267.2563597333865],
      [doc({ id: 1, name: 'Cone1', type: 'cone', suppressed: false, base: [0, 0, 0], axis: [1, 0, 0], radius: '10', top_radius: '0', height: '20', operation: 'new_body', body_names: ['Body1'] }), 2094.395102393194],
      [doc({ id: 1, name: 'Path', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XZ' }, sketch: { constraints: [], curves: [{ id: 'l1', type: 'line', a: 0, b: 1, construction: false }], points: [{ id: 'p1', pos: [0, 0], fixed: false }, { id: 'p2', pos: [0, -30], fixed: false }] } },
        { id: 2, name: 'Pipe1', type: 'pipe', suppressed: false, path_sketch: 1, path: ['l1'], diameter: '10', wall: '2', operation: 'new_body', body_names: ['Body1'] }), 1507.9644737231004],
      [doc(box, { id: 2, name: 'Draft1', type: 'draft', suppressed: false, faces: [[20, 0, 5]], angle: '5', neutral: { type: 'origin', name: 'XY' }, pull: [0, 0, 1] }), 11868.76700471111],
      [doc(box, { id: 2, name: 'Around', type: 'bounding_solid', suppressed: false, bodies: [], margin: '2', body_names: ['Bounding'] }), 32944],
      [doc(box, { id: 2, name: 'Row', type: 'pattern', suppressed: false, bodies: ['Base'], features: [], pattern: { type: 'rectangular', dir1: [1, 0, 0], count1: '3', spacing1: '50' } }), 36000],
    ];
    for (const [d, want] of cases) {
      const { r, errors, volume } = await volumeOf(d, { faceResolver });
      expect(r.geometryComplete, JSON.stringify(r.rows.filter((x) => x.status !== 'converted'))).toBe(true);
      expect(errors).toEqual([]);
      near(volume, want);
    }
  });
});
