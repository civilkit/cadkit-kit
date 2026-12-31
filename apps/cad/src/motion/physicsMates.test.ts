import { describe, expect, it } from 'vitest';
import { createPhysicsWorld } from '@kit/physics';
import {
  fixedComponentIds,
  mateFaceNamesForPhysics,
  matesToPhysicsJoints,
  type MateComponentFrame,
  type MateFeatureLike,
} from './physicsMates';

const ID_X = [1, 0, 0];
const ID_Y = [0, 1, 0];
const ID_Z = [0, 0, 1];

describe('matesToPhysicsJoints', () => {
  it('converts connector-based revolute mate with world frame and converts degree limits to radians', () => {
    const features: MateFeatureLike[] = [
      { id: 'I1', type: 'insertPart', fixed: true },
      { id: 'I2', type: 'insertPart' },
      {
        id: 'M1',
        type: 'mate',
        kind: 'revolute',
        a: { kind: 'connector', id: 'C1', component: 'I1' },
        b: { kind: 'connector', id: 'C2', component: 'I2' },
        min: -45,
        max: 90,
      },
    ];
    const components: MateComponentFrame[] = [
      {
        id: 'I1',
        place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z },
        connectors: [['C1', { o: [10, 20, 30], x: ID_X, y: ID_Z, z: [0, -1, 0] }]],
      },
      {
        id: 'I2',
        place: { o: [10, 20, 30], x: ID_X, y: ID_Y, z: ID_Z },
        connectors: [['C2', { o: [10, 20, 30], x: ID_X, y: ID_Z, z: [0, -1, 0] }]],
      },
    ];

    const joints = matesToPhysicsJoints(features, components);
    expect(joints).toHaveLength(1);
    expect(joints[0]).toEqual({
      id: 'M1',
      kind: 'revolute',
      bodyA: 'I1',
      bodyB: 'I2',
      anchorMm: [10, 20, 30],
      axis: [0, -1, 0],
      limits: [-Math.PI / 4, Math.PI / 2],
    });
  });

  it('converts slider and prismatic mates with mm limits', () => {
    const features: MateFeatureLike[] = [
      { id: 'I1', type: 'insertPart', fixed: true },
      { id: 'I2', type: 'insertPart' },
      { id: 'I3', type: 'insertPart' },
      {
        id: 'M_SLIDE',
        type: 'mate',
        kind: 'slider',
        a: { kind: 'connector', id: 'RAIL', component: 'I1' },
        b: { kind: 'connector', id: 'CAR', component: 'I2' },
        min: 0,
        max: 120,
      },
      {
        id: 'M_PRISM',
        type: 'mate',
        kind: 'prismatic',
        a: 'I1:RAIL',
        b: 'I3:CAR2',
        dir: [2, 0, 0],
        min: -10,
        max: 50,
      },
    ];
    const components: MateComponentFrame[] = [
      {
        id: 'I1',
        connectors: [['RAIL', { o: [0, 5, 10], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }]],
      },
      {
        id: 'I2',
        connectors: [['CAR', { o: [0, 5, 10], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }]],
      },
      {
        id: 'I3',
        connectors: [['CAR2', { o: [15, 5, 10], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] }]],
      },
    ];

    const joints = matesToPhysicsJoints(features, components);
    expect(joints).toHaveLength(2);
    expect(joints[0]).toEqual({
      id: 'M_SLIDE',
      kind: 'prismatic',
      bodyA: 'I1',
      bodyB: 'I2',
      anchorMm: [0, 5, 10],
      axis: [1, 0, 0],
      limits: [0, 120],
    });
    expect(joints[1]).toEqual({
      id: 'M_PRISM',
      kind: 'prismatic',
      bodyA: 'I1',
      bodyB: 'I3',
      anchorMm: [15, 5, 10],
      axis: [1, 0, 0],
      limits: [-10, 50],
    });
  });

  it('converts ball/spherical and fastened/fixed/lock mates without axis', () => {
    const features: MateFeatureLike[] = [
      { id: 'I1', type: 'insertPart', fixed: true },
      { id: 'I2', type: 'insertPart' },
      { id: 'I3', type: 'insertPart' },
      { id: 'I4', type: 'insertPart' },
      {
        id: 'M_BALL',
        type: 'mate',
        kind: 'ball',
        a: { kind: 'connector', id: 'SOCK', component: 'I1' },
        b: { kind: 'connector', id: 'HEAD', component: 'I2' },
      },
      {
        id: 'M_FAST',
        type: 'mate',
        kind: 'fastened',
        a: { kind: 'connector', id: 'TOP', component: 'I1' },
        b: { kind: 'connector', id: 'BOT', component: 'I3' },
      },
      {
        id: 'M_LOCK',
        type: 'mate',
        kind: 'lock',
        a: 'F2.C0@I3.1',
        b: 'F2.C1@I4.1',
      },
    ];
    const components: MateComponentFrame[] = [
      {
        id: 'I1',
        place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z },
        connectors: [
          ['SOCK', { o: [0, 0, 50], x: ID_X, y: ID_Y, z: ID_Z }],
          ['TOP', { o: [0, 0, 10], x: ID_X, y: ID_Y, z: ID_Z }],
        ],
      },
      {
        id: 'I2',
        connectors: [['HEAD', { o: [0, 0, 50], x: ID_X, y: ID_Y, z: ID_Z }]],
      },
      {
        id: 'I3',
        place: { o: [2, 3, 15], x: ID_X, y: ID_Y, z: ID_Z },
        connectors: [['BOT', { o: [2, 3, 15], x: ID_X, y: ID_Y, z: ID_Z }]],
      },
      {
        id: 'I4',
        place: { o: [12, 3, 15], x: ID_X, y: ID_Y, z: ID_Z },
      },
    ];

    const joints = matesToPhysicsJoints(features, components);
    expect(joints).toEqual([
      { id: 'M_BALL', kind: 'spherical', bodyA: 'I1', bodyB: 'I2', anchorMm: [0, 0, 50] },
      { id: 'M_FAST', kind: 'fixed', bodyA: 'I1', bodyB: 'I3', anchorMm: [2, 3, 15] },
      { id: 'M_LOCK', kind: 'fixed', bodyA: 'I3', bodyB: 'I4', anchorMm: [7, 3, 15] },
    ]);
  });

  it('converts face-based hinge mates (like Assembly: gear train) using cylinder axis and stop face projection', () => {
    const features: MateFeatureLike[] = [
      { id: 'F1', type: 'insertPart', fixed: true },
      { id: 'F2', type: 'insertPart' },
      { id: 'F3', type: 'insertPart' },
      { id: 'F4', type: 'mate', kind: 'hinge', a: 'F4.S.e1@F2.1', b: 'F4.S.e1@F1.1', a2: 'F2.C0@F2.1', b2: 'F2.C1@F1.1' },
      { id: 'F5', type: 'mate', kind: 'hinge', a: 'F4.S.e1@F3.1', b: 'F4.S.e2@F1.1', a2: 'F2.C0@F3.1', b2: 'F2.C1@F1.1' },
      { id: 'F6', type: 'mate', kind: 'gear', a: 'F4.S.e1@F2.1', b: 'F4.S.e1@F3.1', ratio: 2 },
    ];
    const components: MateComponentFrame[] = [
      { id: 'F1', place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
      { id: 'F2', place: { o: [0, 0, 6], x: ID_X, y: ID_Y, z: ID_Z } },
      { id: 'F3', place: { o: [60, 0, 6], x: ID_X, y: ID_Y, z: ID_Z } },
    ];
    const faceGeo = {
      'F4.S.e1@F2.1': { surface: 'cylinder', center: [0, 0, 11], axis: [0, 0, 1], radius: 4 },
      'F4.S.e1@F1.1': { surface: 'cylinder', center: [0, 0, 10], axis: [0, 0, 1], radius: 4 },
      'F2.C0@F2.1': { surface: 'plane', center: [10, 5, 6], normal: [0, 0, -1] },
      'F4.S.e1@F3.1': { surface: 'cylinder', center: [60, 0, 11], axis: [0, 0, 1], radius: 4 },
      'F4.S.e2@F1.1': { surface: 'cylinder', center: [60, 0, 10], axis: [0, 0, 1], radius: 4 },
      'F2.C0@F3.1': { surface: 'plane', center: [70, 5, 6], normal: [0, 0, -1] },
    };

    expect(mateFaceNamesForPhysics(features)).toEqual([
      'F4.S.e1@F2.1',
      'F4.S.e1@F1.1',
      'F2.C0@F2.1',
      'F2.C1@F1.1',
      'F4.S.e1@F3.1',
      'F4.S.e2@F1.1',
      'F2.C0@F3.1',
    ]);
    expect(fixedComponentIds(features)).toEqual(['F1']);

    const joints = matesToPhysicsJoints(features, components, { faceGeo });
    expect(joints).toEqual([
      { id: 'F4', kind: 'revolute', bodyA: 'F1', bodyB: 'F2', anchorMm: [0, 0, 6], axis: [0, 0, 1] },
      { id: 'F5', kind: 'revolute', bodyA: 'F1', bodyB: 'F3', anchorMm: [60, 0, 6], axis: [0, 0, 1] },
    ]);
  });

  it('skips suppressed mates, redundant concentric mates, self-mates, and missing bodies', () => {
    const features: MateFeatureLike[] = [
      { id: 'F1', type: 'insertPart', fixed: true },
      { id: 'F2', type: 'insertPart' },
      { id: 'F3', type: 'insertPart' },
      { id: 'M_SUP', type: 'mate', kind: 'revolute', suppressed: true, a: { kind: 'connector', id: 'C', component: 'F1' }, b: { kind: 'connector', id: 'C', component: 'F2' } },
      { id: 'M_SELF', type: 'mate', kind: 'fixed', a: { kind: 'connector', id: 'C1', component: 'F1' }, b: { kind: 'connector', id: 'C2', component: 'F1' } },
      { id: 'M_HINGE', type: 'mate', kind: 'hinge', a: 'F2.S.e1@F2.1', b: 'F2.S.e1@F1.1' },
      { id: 'M_CONC_DUP', type: 'mate', kind: 'concentric', a: 'F2.S.e1@F2.1', b: 'F2.S.e1@F1.1' },
      { id: 'M_MISSING', type: 'mate', kind: 'spherical', a: { kind: 'connector', id: 'C', component: 'F1' }, b: { kind: 'connector', id: 'C', component: 'F3' } },
    ];
    const components: MateComponentFrame[] = [
      { id: 'F1', place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
      { id: 'F2', place: { o: [10, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
      { id: 'F3', place: { o: [20, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
    ];

    const joints = matesToPhysicsJoints(features, components, {
      bodyIds: new Set(['F1', 'F2']),
    });
    expect(joints).toHaveLength(1);
    expect(joints[0]).toMatchObject({ id: 'M_HINGE', kind: 'revolute', bodyA: 'F1', bodyB: 'F2' });
  });

  it('applies separate angle Limits mates to hinge joints (e.g. assembly-hinge-door 0..110 deg) and offsets from assembled pose', async () => {
    const features: MateFeatureLike[] = [
      { id: 'F1', type: 'insertPart', fixed: true },
      { id: 'F2', type: 'insertPart' },
      { id: 'F3', type: 'mate', kind: 'hinge', a: 'F4.S.e1@F2.1', b: 'F4.S.e1@F1.1', a2: 'F2.C0@F2.1', b2: 'F2.C1@F1.1' },
      { id: 'F4', type: 'mate', kind: 'limits', of: 'angle', min: 0, max: 110, a: 'F2.S.e2@F2.1', b: 'F2.S.e2@F1.1' },
    ];
    const components: MateComponentFrame[] = [
      { id: 'F1', place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
      { id: 'F2', place: { o: [0, 0, 0], x: ID_X, y: ID_Y, z: ID_Z } },
    ];

    // Limit faces must be requested from controller.measure
    expect(mateFaceNamesForPhysics(features)).toContain('F2.S.e2@F2.1');
    expect(mateFaceNamesForPhysics(features)).toContain('F2.S.e2@F1.1');

    // Case 1: assembled closed (faces parallel -> theta0 = 0 deg) -> limits [0, 110 deg]
    const faceGeoClosed = {
      'F4.S.e1@F2.1': { surface: 'cylinder', center: [0, 0, 5], axis: [0, 0, 1], radius: 4 },
      'F4.S.e1@F1.1': { surface: 'cylinder', center: [0, 0, 5], axis: [0, 0, 1], radius: 4 },
      'F2.S.e2@F2.1': { surface: 'plane', center: [20, 0, 5], normal: [0, 1, 0] },
      'F2.S.e2@F1.1': { surface: 'plane', center: [20, 0, 0], normal: [0, 1, 0] },
    };
    const closedJoints = matesToPhysicsJoints(features, components, { faceGeo: faceGeoClosed });
    expect(closedJoints).toHaveLength(1);
    expect(closedJoints[0]!.limits?.[0]).toBeCloseTo(0, 6);
    expect(closedJoints[0]!.limits?.[1]).toBeCloseTo((110 * Math.PI) / 180, 6);

    // Case 2: assembled open at +30 deg (normal on bodyB/Door rotated +30 deg from bodyA/Frame around +Z) -> relative [-30, +80 deg]
    const rad30 = (30 * Math.PI) / 180;
    const faceGeoOpen30 = {
      ...faceGeoClosed,
      'F2.S.e2@F1.1': { surface: 'plane', center: [20, 0, 0], normal: [1, 0, 0] },
      'F2.S.e2@F2.1': { surface: 'plane', center: [20, 0, 5], normal: [Math.cos(rad30), Math.sin(rad30), 0] },
    };
    const openJoints = matesToPhysicsJoints(features, components, { faceGeo: faceGeoOpen30 });
    expect(openJoints[0]!.limits?.[0]).toBeCloseTo((-30 * Math.PI) / 180, 6);
    expect(openJoints[0]!.limits?.[1]).toBeCloseTo((80 * Math.PI) / 180, 6);

    // End-to-end Rapier check: +20 RPM opens Door (F2) ANTICLOCKWISE (+110 deg around +Z, matching mate solver),
    // and -20 RPM holds at 0 deg!
    const box = (cx: number, w: number, d: number, h: number) => ({
      positions: new Float32Array([
        cx - w / 2, -d / 2, 0, cx + w / 2, -d / 2, 0, cx + w / 2, d / 2, 0, cx - w / 2, d / 2, 0,
        cx - w / 2, -d / 2, h, cx + w / 2, -d / 2, h, cx + w / 2, d / 2, h, cx - w / 2, d / 2, h,
      ]),
      indices: new Uint32Array([
        0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
        2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
      ]),
    });
    const world = await createPhysicsWorld({ gravity: [0, 0, 0] });
    world.addBody({ id: 'F1', mesh: box(0, 40, 40, 10), kind: 'fixed' });
    world.addBody({ id: 'F2', mesh: box(25, 50, 10, 10), kind: 'dynamic', density: 7850 });
    world.addJoint(closedJoints[0]!);

    const doorAngleDeg = () => {
      const r = world.poses().get('F2')!.r;
      // Right-handed anticlockwise rotation around +Z seen from top: r[0]=cos(theta), r[3]=sin(theta)
      return (Math.atan2(r[3]!, r[0]!) * 180) / Math.PI;
    };

    // +20 RPM -> opens anticlockwise (+110 deg), matching mate solver at 110 deg
    world.setMotorVelocity('F3', (20 * 2 * Math.PI) / 60, 40);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    const openDeg = doorAngleDeg();
    expect(openDeg).toBeGreaterThan(107);
    expect(openDeg).toBeLessThan(113);

    // -20 RPM -> closes back to 0 deg and holds (never swings negative)
    world.setMotorVelocity('F3', (-20 * 2 * Math.PI) / 60, 40);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    const closedDeg = doorAngleDeg();
    expect(closedDeg).toBeGreaterThan(-3);
    expect(closedDeg).toBeLessThan(3);
    world.dispose();
  });

  it('applies separate distance Limits mates to prismatic joints and offsets from assembled gap', () => {
    const features: MateFeatureLike[] = [
      { id: 'I1', type: 'insertPart', fixed: true },
      { id: 'I2', type: 'insertPart' },
      { id: 'M1', type: 'mate', kind: 'slider', a: { kind: 'connector', id: 'R', component: 'I1' }, b: { kind: 'connector', id: 'C', component: 'I2' } },
      { id: 'M2', type: 'mate', kind: 'limits', of: 'distance', min: 0, max: 60, a: 'F1.C0@I1.1', b: 'F1.C0@I2.1' },
    ];
    const components: MateComponentFrame[] = [
      { id: 'I1', connectors: [['R', { o: [0, 0, 0], x: ID_Y, y: ID_Z, z: ID_X }]] },
      { id: 'I2', connectors: [['C', { o: [15, 0, 0], x: ID_Y, y: ID_Z, z: ID_X }]] },
    ];
    const faceGeo = {
      'F1.C0@I1.1': { surface: 'plane', center: [0, 0, 0], normal: [1, 0, 0] },
      'F1.C0@I2.1': { surface: 'plane', center: [15, 0, 0], normal: [1, 0, 0] },
    };
    const joints = matesToPhysicsJoints(features, components, { faceGeo });
    expect(joints).toHaveLength(1);
    expect(joints[0]!.limits).toEqual([-15, 45]);
  });
});
