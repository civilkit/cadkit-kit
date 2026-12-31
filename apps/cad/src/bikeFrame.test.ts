import { describe, expect, it } from 'vitest';
import { DEFAULT_BIKE_FRAME as D, headJoinOffset, bikeFrameFeatures, bikeFrameIssue, bikeFrameOps, bikeFrameReadout, bikeSkeleton, effectiveReach, rearAxleX, reachForWheelbase, type BikeFrameParams } from './bikeFrame';
import { skeletonJoints, skeletonSegments } from './frame/frameGeom';
import { paramsFromFeature } from './frame/frameLib';
import './i18n';

const pt = (p: BikeFrameParams, id: string) => { const q = bikeSkeleton(p).points.find((x) => x.id === id)!; return [q.x, q.y, q.z]; };
describe('bicycle frame rules', () => {
  it('places the points from the angles: seat tube along the seat angle, head tube along the head angle, axle at the chain stay length', () => {
    const top = pt(D, 'seatTop');
    expect(Math.atan2(top[2], -top[0]) * 180 / Math.PI).toBeCloseTo(73, 2);
    expect(Math.hypot(top[0], top[2])).toBeCloseTo(D.seatTube + D.seatTubeExtra, 2);
    const hb = pt(D, 'headBot'), ht = pt(D, 'headTop');
    expect(Math.atan2(ht[2] - hb[2], ht[0] - hb[0]) * 180 / Math.PI).toBeCloseTo(180 - 72, 2);   // runs back and up
    expect(Math.hypot(ht[0] - hb[0], ht[2] - hb[2])).toBeCloseTo(130, 2);
    const ax = pt(D, 'axleL');
    expect(Math.hypot(ax[0], ax[2])).toBeCloseTo(420, 2);
    expect(ax[2]).toBe(70);
    expect(ax[1]).toBe(67.5);
    expect(pt(D, 'axleR')[1]).toBe(-67.5);
  });
  it('the skeleton is symmetric and every member ends on its neighbour: shell, tees on seat and head tube, stays on the dropouts', () => {
    const sk = bikeSkeleton(D);
    expect(sk.lines.map((l) => l.id)).toEqual(['shell', 'dropL', 'dropR', 'seat', 'down', 'head', 'top', 'csL', 'csR', 'ssL', 'ssR']);
    const feats = bikeFrameFeatures(D, 1);
    const segs = skeletonSegments(feats[0], null);
    const j = skeletonJoints(segs).map((x) => `${x.kind}:${x.a}>${x.b}`);
    expect(j).toContain('tee:top>seat');
    expect(j).toContain('tee:top>head');
    expect(j).toContain('tee:down>head');
    expect(j).toContain('corner:csL>shell'.replace('csL>shell', 'shell>csL'));
    // the stays land on the upper part of each dropout plate (the chain stays at the axle, the middle of it); their other ends sit beside the seat tube, which the kernel cuts as a tee
    expect(j.filter((x) => x.startsWith('tee:ss'))).toEqual(['tee:ssL>dropL', 'tee:ssR>dropR']);
    expect(j).toContain('tee:csL>dropL');
  });
  it('the frame feature follows the sketch with the tubes of each member, and the Frame panel can read it back', () => {
    const [sk, fr] = bikeFrameFeatures(D, 3);
    expect([sk.id, fr.id, fr.sketch]).toEqual(['F3', 'F4', 'F3']);
    const members = fr.members as Array<{ segment: string; profile: { id: string } }>;
    expect(members.find((m) => m.segment === 'head')!.profile.id).toBe('bike-tube-44x2');
    expect(members.find((m) => m.segment === 'ssL')!.profile.id).toBe('bike-tube-16x1.2');
    expect(members.find((m) => m.segment === 'top')).toBeUndefined();   // the frame's own section
    expect(paramsFromFeature(fr)?.members?.length).toBe(members.length);
    expect((fr.library as { profiles: unknown[] }).profiles.length).toBeGreaterThan(5);   // the bike tubes are the file's own stock: they travel with it
  });
  it('the ops are one group with the sketch then the frame', () => {
    const ops = bikeFrameOps({ features: [{ id: 'F1' }] }, D);
    expect(JSON.stringify(ops)).toContain('"type":"sketch3d"');
    expect(JSON.stringify(ops).indexOf('sketch3d')).toBeLessThan(JSON.stringify(ops).indexOf('"type":"frame"'));
  });
  it('wheelbase as the input solves the reach (and the reach back to the same wheelbase)', () => {
    const wb = bikeFrameReadout(D).wheelbase;
    const reach = reachForWheelbase(D, wb);
    expect(reach).toBeCloseTo(D.reach, 0);
    const p = { ...D, drive: 'wheelbase' as const, wheelbase: 1020 };
    expect(effectiveReach(p)).toBeGreaterThan(D.reach);
    expect(bikeFrameReadout(p).wheelbase).toBeCloseTo(1020, -0.5);
    expect(rearAxleX(D)).toBeCloseTo(-Math.sqrt(420 ** 2 - 70 ** 2), 6);
    expect(wb).toBeGreaterThan(900);
    expect(wb).toBeLessThan(1200);
  });
  it('says what stops the frame', () => {
    expect(bikeFrameIssue(D)).toBeNull();
    expect(bikeFrameIssue({ ...D, seatAngle: 20 })).toEqual({ code: 'angle', arg: 'seat' });
    expect(bikeFrameIssue({ ...D, chainStay: 100 })).toEqual({ code: 'stay' });
    expect(bikeFrameIssue({ ...D, tubes: { ...D.tubes, top: [31.8, 20] } })).toEqual({ code: 'tube', arg: 'top' });
    expect(bikeFrameIssue({ ...D, drive: 'wheelbase', wheelbase: 400 })).toEqual({ code: 'wheelbase' });
  });
  it('the readout agrees with the skeleton points: reach, stack, bottom bracket drop, chain stay, top tube', () => {
    const r = bikeFrameReadout(D), ht = pt(D, 'headTop'), ax = pt(D, 'axleL'), tj = pt(D, 'topHead'), ts = pt(D, 'topSeat');
    expect([r.reach, ht[2]]).toEqual([385, D.stack]);
    expect(ax[2]).toBe(D.bbDrop);
    expect(Math.round(Math.hypot(ax[0], ax[2]))).toBe(r.chainStay);
    expect(Math.round(Math.hypot(ts[0] - tj[0], ts[2] - tj[2]))).toBe(r.topTube);
  });
  it('the default frame stands level: the front axle (fork length and offset down the head tube) is as high as the rear one', () => {
    expect(Math.abs(bikeFrameReadout(D).axleRise)).toBeLessThanOrEqual(1);
    expect(Math.abs(bikeFrameReadout({ ...D, stack: D.stack + 40 }).axleRise)).toBeGreaterThan(30);
  });
  it('the head tube runs on past the top tube and the down tube joins: by at least their radius and 15 mm at each end, and the joins stay clear on a short head tube', () => {
    const along = (id: string) => { const a = pt(D, 'headTop'), b = pt(D, id); return Math.hypot(a[0] - b[0], a[2] - b[2]); };
    const topStub = along('topHead') - D.tubes.top[0] / 2;
    const downStub = D.headTube - along('downHead') - D.tubes.down[0] / 2;
    expect(topStub).toBeGreaterThanOrEqual(15);
    expect(downStub).toBeGreaterThanOrEqual(15);
    expect(headJoinOffset({ headTube: 80 }) * 2).toBeLessThan(80);
  });
  it('both seat stays arrive at the same height on the seat tube, side by side, clear of each other and inside its section', () => {
    const sk = bikeSkeleton(D);
    const pt = (id: string) => sk.points.find((q) => q.id === id)!;
    const l = pt('ssTubeL'), r = pt('ssTubeR');
    expect(l.z).toBe(r.z);
    expect(l.x).toBe(r.x);
    expect(l.y).toBeCloseTo(-r.y, 9);
    const stayR = D.tubes.seatStay[0] / 2, seatR = D.tubes.seat[0] / 2;
    expect(r.y - l.y, 'the stays do not touch each other').toBeLessThan(-2 * stayR);
    expect(Math.abs(l.y) + stayR, 'the stay stays inside the seat tube section (not through the far side)').toBeLessThan(seatR * 2);
    expect(Math.abs(l.y)).toBeLessThan(seatR);
    // the same distance along the seat tube axis
    const bb = pt('bb'), top = pt('seatTop');
    const u = [top.x - bb.x, top.z - bb.z], n = Math.hypot(u[0], u[1]);
    const along = (q: { x: number; z: number }) => ((q.x - bb.x) * u[0] + (q.z - bb.z) * u[1]) / n;
    expect(along(l)).toBeCloseTo(along(r), 9);
    expect(along(l)).toBeCloseTo(D.seatTube - D.seatStayDrop, 3);
  });
  it('the seat stay lands on the upper part of the dropout plate, the chain stay at the axle', () => {
    const sk = bikeSkeleton(D);
    const pt = (id: string) => sk.points.find((q) => q.id === id)!;
    const top = pt('dropTopL'), end = pt('dropEndL'), axle = pt('axleL'), foot = pt('ssFootL');
    expect(top.z).toBeGreaterThan(foot.z);
    expect(foot.z).toBeGreaterThan(axle.z);
    expect(axle.z).toBeGreaterThan(end.z);
    expect(sk.lines.find((q) => q.id === 'ssL')!.a).toBe('ssFootL');
    expect(sk.lines.find((q) => q.id === 'csL')!.b).toBe('axleL');
  });
});

describe('trail and wheel flop', () => {
  const at = (patch: Partial<BikeFrameParams>) => bikeFrameReadout({ ...D, ...patch });
  it('matches figures worked by hand: (R cos HA - offset) / sin HA, flop = trail sin HA cos HA', () => {
    // 72 deg, 45 mm, R 336: (103.830 - 45) / 0.951057 = 61.86; x 0.951057 x 0.309017 = 18.18
    expect(at({ headAngle: 72, forkOffset: 45, wheelRadius: 336 })).toMatchObject({ trail: 62, wheelFlop: 18 });
    // 73 deg, 43 mm, R 340: (99.406 - 43) / 0.956305 = 58.98; x 0.956305 x 0.292372 = 16.49
    expect(at({ headAngle: 73, forkOffset: 43, wheelRadius: 340 })).toMatchObject({ trail: 59, wheelFlop: 16 });
  });
  it('is negative when the offset puts the contact patch ahead of the steering axis, and a wheel radius must be above zero', () => {
    expect(at({ headAngle: 72, forkOffset: 140, wheelRadius: 336 }).trail).toBeLessThan(0);
    expect(bikeFrameIssue({ ...D, wheelRadius: 0 })).toEqual({ code: 'size', arg: 'wheelRadius' });
  });
});
