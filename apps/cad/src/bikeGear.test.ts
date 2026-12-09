import { describe, expect, it } from 'vitest';
import { DEFAULT_BIKE, LINKS_WARN, bikeFeatures, bikeIssue, bikeOps, bikeReadout, chainFit, chainPath, loopLength, parseTeeth, sprocketGeom, sprocketHoles, sprocketOutline, type BikeParams } from './bikeGear';

const bike = (over: Partial<BikeParams> = {}): BikeParams => ({ ...DEFAULT_BIKE, ring: { ...DEFAULT_BIKE.ring }, cassette: { ...DEFAULT_BIKE.cassette, teeth: [...DEFAULT_BIKE.cassette.teeth] }, chain: { ...DEFAULT_BIKE.chain }, ...over });

describe('sprocket geometry (ISO 606)', () => {
  it('the pitch radius puts the roller centres one pitch apart', () => {
    for (const z of [11, 34, 50]) {
      const g = sprocketGeom(z, 12.7, 7.75);
      expect(2 * g.R * Math.sin(Math.PI / z)).toBeCloseTo(12.7, 9);
    }
    expect(2 * sprocketGeom(50, 12.7, 7.75).R).toBeCloseTo(202.26, 1);   // the pitch diameter of a 50T chainring
  });
  it('the roller seat is just larger than the roller and every tooth keeps a land', () => {
    for (const z of [9, 11, 24, 50, 60]) {
      const g = sprocketGeom(z, 12.7, 7.75);
      expect(g.ri).toBeGreaterThan(7.75 / 2);
      expect(g.ri).toBeLessThan(7.75 / 2 + 0.5);
      expect(g.land).toBeGreaterThanOrEqual(0.39);
      expect(g.ra).toBeGreaterThan(g.R);
    }
  });
  it('the outline has a seat arc and two flanks per gap and a tip arc per tooth, with exact coordinates', () => {
    const o = sprocketOutline(11, 12.7, 7.75, [0, 0]);
    expect(o.entities.filter((e) => e.type === 'arc').length).toBe(2 * 11);
    expect(o.entities.filter((e) => e.type === 'line').length).toBe(2 * 11);
    const p = o.points.find((q) => q.id === 'p1')!;
    expect(p).toEqual({ id: 'p1', x: 0, y: 0 });
    // every arc's two ends lie on its circle (otherwise the outline does not close)
    const pt = new Map(o.points.map((q) => [q.id, q]));
    for (const e of o.entities.filter((x) => x.type === 'arc')) {
      const c = pt.get(e.c as string)!, a = pt.get(e.p1 as string)!, b = pt.get(e.p2 as string)!;
      expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeCloseTo(Math.hypot(b.x - c.x, b.y - c.y), 9);
    }
  });
  it('the holes are circles of one sketch: the bore and the bolts', () => {
    const h = sprocketHoles([0, 0], { bore: 90, bcd: 110, bolts: 5, boltDia: 8.5 });
    expect(h.entities.length).toBe(6);
    expect(sprocketHoles([0, 0], { bore: 0 }).entities.length).toBe(0);
  });
});

describe('the chain', () => {
  it('rounds the link count up to an even number and fits the centre distance to it exactly', () => {
    const r1 = sprocketGeom(50, 12.7, 7.75).R, r2 = sprocketGeom(15, 12.7, 7.75).R;
    const f = chainFit(r1, r2, 410, 12.7)!;
    expect(f.links % 2).toBe(0);
    expect(f.length).toBeCloseTo(f.links * 12.7, 9);
    expect(loopLength(r1, r2, f.centre)).toBeCloseTo(f.length, 6);
    expect(f.centre).toBeGreaterThanOrEqual(410);
    expect(f.centre - 410).toBeLessThan(2 * 12.7 + 1);
    expect(f.links).toBeGreaterThan(90); expect(f.links).toBeLessThan(110);
  });
  it('is null when the sprockets touch', () => {
    expect(chainFit(100, 30, 130, 12.7)).toBeNull();
  });
  it('the path is open: it stops short of its start, and its pieces meet exactly', () => {
    const p = chainPath(100, 30, 410, 1260);
    expect(p.entities.length).toBe(5);
    const pt = new Map(p.points.map((q) => [q.id, q]));
    const ends = p.entities.map((e) => [pt.get(e.p1 as string)!, pt.get(e.p2 as string)!]);
    for (let i = 0; i < ends.length - 1; i++) { expect(ends[i][1].x).toBe(ends[i + 1][0].x); expect(ends[i][1].y).toBe(ends[i + 1][0].y); }
    const first = ends[0][0], last = ends[ends.length - 1][1];
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeGreaterThan(0.2);
  });
});

describe('checks and readout', () => {
  it('the defaults are valid', () => { expect(bikeIssue(bike())).toBeNull(); });
  it('names the first problem', () => {
    expect(bikeIssue(bike({ ring: { ...DEFAULT_BIKE.ring, on: false }, cassette: { ...DEFAULT_BIKE.cassette, on: false } }))?.code).toBe('nothing');
    expect(bikeIssue(bike({ roller: 13 }))?.code).toBe('pitch');
    expect(bikeIssue(bike({ ring: { ...DEFAULT_BIKE.ring, teeth: 5 } }))?.code).toBe('teeth');
    expect(bikeIssue(bike({ ring: { ...DEFAULT_BIKE.ring, bore: 300 } }))?.code).toBe('size');
    expect(bikeIssue(bike({ ring: { ...DEFAULT_BIKE.ring, bcd: 40 } }))?.code).toBe('bolts');
    expect(bikeIssue(bike({ ring: { ...DEFAULT_BIKE.ring, thickness: 3 } }))?.code).toBe('width');
    expect(bikeIssue(bike({ cassette: { ...DEFAULT_BIKE.cassette, thickness: 5 } }))?.code).toBe('size');
  });
  it('warns when the sprockets collide at the centre distance', () => {
    expect(bikeIssue(bike({ centre: 130 }))?.code).toBe('collide');
    expect(bikeIssue(bike({ centre: 130, chain: { ...DEFAULT_BIKE.chain, mode: 'simple' } }))?.code).toBe('collide');
  });
  it('reports the chain length and links, and warns about many links only in Links mode', () => {
    const off = bikeReadout(bike());
    expect(off.chain).toBeNull();
    const simple = bikeReadout(bike({ chain: { ...DEFAULT_BIKE.chain, mode: 'simple' } }));
    expect(simple.chain!.links).toBeGreaterThan(LINKS_WARN);
    expect(simple.warnings).toEqual([]);
    expect(simple.ratio).toBeCloseTo(50 / 15, 3);
    expect(bikeReadout(bike({ chain: { ...DEFAULT_BIKE.chain, mode: 'links' } })).warnings).toEqual(['tooMany']);
  });
  it('reads a typed tooth list', () => {
    expect(parseTeeth('11 13, 15;17-19')).toEqual([11, 13, 15, 17, 18, 19]);
    expect(parseTeeth('x')).toEqual([]);
  });
});

describe('the features', () => {
  const kinds = (p: BikeParams): string[] => bikeFeatures(p, 1).map((f) => f.type);
  it('a sprocket is a plane, a profile sketch, a body, a bore sketch and a cut', () => {
    const f = bikeFeatures(bike({ cassette: { ...DEFAULT_BIKE.cassette, on: false } }), 1);
    expect(f.map((x) => x.type)).toEqual(['plane', 'sketch', 'extrude', 'sketch', 'extrude']);
    expect(f[2]).toMatchObject({ op: 'newBody', body: 'Chainring 50T', depth: 2 });
    expect(f[4]).toMatchObject({ op: 'cut' });
  });
  it('the cassette makes one body per sprocket, each on its own plane along the axle', () => {
    const f = bikeFeatures(bike({ ring: { ...DEFAULT_BIKE.ring, on: false } }), 1);
    const planes = f.filter((x) => x.type === 'plane').map((x) => x.offset);
    expect(planes).toEqual(DEFAULT_BIKE.cassette.teeth.map((_, i) => Math.round(i * 4.3 * 1000) / 1000));
    expect(f.filter((x) => x.type === 'extrude' && x.op === 'newBody').length).toBe(DEFAULT_BIKE.cassette.teeth.length);
  });
  it('a repeated tooth count gets a body name of its own', () => {
    const f = bikeFeatures(bike({ ring: { ...DEFAULT_BIKE.ring, on: false }, cassette: { ...DEFAULT_BIKE.cassette, teeth: [11, 11] } }), 1);
    const names = f.filter((x) => x.op === 'newBody').map((x) => x.body);
    expect(new Set(names).size).toBe(2);
  });
  it('the chain is one curve pattern of the link pair along an open path; Simple has no rollers or pins', () => {
    const simple = bikeFeatures(bike({ chain: { ...DEFAULT_BIKE.chain, mode: 'simple' } }), 1);
    const links = bikeFeatures(bike({ chain: { ...DEFAULT_BIKE.chain, mode: 'links' } }), 1);
    const pat = (fs: ReturnType<typeof bikeFeatures>) => fs.find((x) => x.type === 'curvepattern')!;
    expect(pat(simple).seeds).toHaveLength(4);
    expect(pat(links).seeds).toHaveLength(8);
    expect((pat(links).count as number) * 2).toBe(bikeReadout(bike({ chain: { ...DEFAULT_BIKE.chain, mode: 'links' } })).chain!.links);
    expect(pat(links)).toMatchObject({ spacing: 25.4, orientation: 'tangent' });
    expect(kinds(bike())).not.toContain('curvepattern');
  });
  it('the ids continue from the document and the ops are added in one tree folder', () => {
    const ops = bikeOps({ features: [{ id: 'F7' }], seq: 3 }, bike({ cassette: { ...DEFAULT_BIKE.cassette, on: false } }));
    expect(ops[0]).toMatchObject({ op: 'add', feature: { type: 'plane', id: 'F8' } });
    expect(new Set(ops.map((o) => (o as unknown as { feature: { group: string } }).feature.group)).size).toBe(1);
  });
});
