// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createPhysicsWorld, isRapierLoaded } from './index';

function boxMeshMm(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const positions = new Float32Array([
    cx - hx, cy - hy, cz - hz,
    cx + hx, cy - hy, cz - hz,
    cx + hx, cy + hy, cz - hz,
    cx - hx, cy + hy, cz - hz,
    cx - hx, cy - hy, cz + hz,
    cx + hx, cy - hy, cz + hz,
    cx + hx, cy + hy, cz + hz,
    cx - hx, cy + hy, cz + hz,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
  ]);
  return { positions, indices };
}

describe('@kit/physics (lazy Rapier3D)', () => {
  it('stays unloaded until createPhysicsWorld is called', () => {
    expect(isRapierLoaded()).toBe(false);
  });

  it('drops a dynamic box under Z-down gravity and lands on the ground plane', async () => {
    const world = await createPhysicsWorld({ gravity: [0, 0, -9.81], groundZMm: 0 });
    expect(isRapierLoaded()).toBe(true);
    expect(world.addBody({ id: 'cube', mesh: boxMeshMm(0, 0, 500, 100, 100, 100), kind: 'dynamic' })).toBe(true);

    // At t = 0, pose is identity (zero delta)
    const p0 = world.poses().get('cube')!;
    expect(Math.abs(p0.t[2]!)).toBeLessThan(1e-3);

    // Step 2 seconds (120 frames @ 60 Hz)
    for (let i = 0; i < 120; i++) world.step();

    // Box started at Z=500mm (bottom at Z=450mm), should settle with bottom near Z=0mm (deltaZ ≈ -450mm)
    const p1 = world.poses().get('cube')!;
    expect(p1.t[2]!).toBeLessThan(-400);
    expect(p1.t[2]!).toBeGreaterThan(-470);

    // Reset returns exact identity delta
    world.reset();
    const pReset = world.poses().get('cube')!;
    expect(Math.abs(pReset.t[2]!)).toBeLessThan(1e-3);

    world.dispose();
  });

  it('resolves dynamic-on-fixed collision and revolute joint swing', async () => {
    const world = await createPhysicsWorld({ gravity: [0, 0, -9.81], groundZMm: null });
    expect(world.addBody({ id: 'anchor', mesh: boxMeshMm(0, 0, 500, 40, 40, 40), kind: 'fixed' })).toBe(true);
    expect(world.addBody({ id: 'arm', mesh: boxMeshMm(100, 0, 500, 200, 20, 20), kind: 'dynamic' })).toBe(true);
    expect(world.addJoint({
      id: 'hinge',
      kind: 'revolute',
      bodyA: 'anchor',
      bodyB: 'arm',
      anchorMm: [0, 0, 500],
      axis: [0, 1, 0],
    })).toBe(true);

    // Step ~0.25s (15 frames @ 60 Hz) so the 200mm pendulum swings down toward the bottom of its arc
    for (let i = 0; i < 15; i++) world.step();

    const anchorPose = world.poses().get('anchor')!;
    expect(Math.hypot(anchorPose.t[0]!, anchorPose.t[1]!, anchorPose.t[2]!)).toBeLessThan(1e-3);

    // Arm should swing downward around Y-axis pivot without detaching (centroid drops in Z)
    const armPose = world.poses().get('arm')!;
    const cx = armPose.r[0]! * 100 + armPose.r[2]! * 500 + armPose.t[0]!;
    const cz = armPose.r[6]! * 100 + armPose.r[8]! * 500 + armPose.t[2]!;
    // Distance from pivot [0, 0, 500] should remain ~100 mm
    const distFromPivot = Math.hypot(cx - 0, cz - 500);
    expect(distFromPivot).toBeGreaterThan(95);
    expect(distFromPivot).toBeLessThan(105);
    expect(cz).toBeLessThan(490);

    world.dispose();
  });

  it('matches hand-worked mass = rho * V, rebound height h1/h0 = e^2, and friction threshold tan(theta) = mu', async () => {
    // 1. Hand-worked mass: 100 x 50 x 20 mm = 1.0e-4 m³
    //    Aluminium 6061 (2700 kg/m³) -> 0.270 kg; Mild steel (7850 kg/m³) -> 0.785 kg
    const massWorld = await createPhysicsWorld({ gravity: [0, 0, -9.81] });
    massWorld.addBody({ id: 'al', mesh: boxMeshMm(0, 0, 100, 100, 50, 20), kind: 'dynamic', density: 2700 });
    massWorld.addBody({ id: 'st', mesh: boxMeshMm(200, 0, 100, 100, 50, 20), kind: 'dynamic', density: 7850 });
    expect(massWorld.bodyMassKg?.('al')).toBeCloseTo(0.27, 4);
    expect(massWorld.bodyMassKg?.('st')).toBeCloseTo(0.785, 4);
    massWorld.dispose();

    // 2. Hand-worked rebound height: 67 mm sphere (r=33.5 mm) dropped from Z=1000 mm onto fixed slab at Z=0
    //    Clear drop h0 = 966.5 mm. With e = 0.76, theoretical h1 = e^2 * h0 = 0.5776 * 966.5 = 558.3 mm.
    const bounceWorld = await createPhysicsWorld({ gravity: [0, 0, -9.81] });
    bounceWorld.addBody({ id: 'court', mesh: boxMeshMm(0, 0, -12.5, 600, 360, 25), kind: 'fixed', restitution: 1.0 });
    const spherePts: number[] = [];
    for (let i = 0; i <= 12; i++) {
      const th = (i / 12) * Math.PI;
      for (let j = 0; j < 16; j++) {
        const ph = (j / 16) * 2 * Math.PI;
        spherePts.push(33.5 * Math.sin(th) * Math.cos(ph), 33.5 * Math.sin(th) * Math.sin(ph), 1000 + 33.5 * Math.cos(th));
      }
    }
    bounceWorld.addBody({ id: 'ball', mesh: { positions: new Float32Array(spherePts) }, kind: 'dynamic', density: 360, restitution: 0.76, linearDamping: 0 });
    let prevZ = 1000;
    let goingUp = false;
    let firstPeakH = 0;
    for (let f = 0; f < 120; f++) {
      bounceWorld.step(1 / 60);
      const z = 1000 + bounceWorld.poses().get('ball')!.t[2]!;
      if (z > prevZ + 1e-3) goingUp = true;
      else if (goingUp) { firstPeakH = prevZ - 33.5; break; }
      prevZ = z;
    }
    const expectedH1 = 0.76 * 0.76 * (1000 - 33.5); // 558.3 mm
    expect(firstPeakH).toBeGreaterThan(expectedH1 * 0.94);
    expect(firstPeakH).toBeLessThan(expectedH1 * 1.06);
    bounceWorld.dispose();

    // 3. Hand-worked friction threshold on a 30° incline (tan 30° ≈ 0.5774):
    //    Simulate 30° slope by tilting gravity to g = [g*sin(30°), 0, -g*cos(30°)] on a flat fixed plane!
    //    High friction mu = 0.80 (> 0.5774) -> holds still; low friction mu = 0.30 (< 0.5774) -> slides ~295 mm in 0.5 s.
    const sin30 = 0.5;
    const cos30 = Math.sqrt(3) / 2;
    const fricWorld = await createPhysicsWorld({ gravity: [9.81 * sin30, 0, -9.81 * cos30] });
    fricWorld.addBody({ id: 'plane', mesh: boxMeshMm(0, 0, -10, 2000, 1000, 20), kind: 'fixed', friction: 0.80, restitution: 0 });
    fricWorld.addBody({ id: 'hold', mesh: boxMeshMm(0, -150, 20, 40, 40, 40), kind: 'dynamic', friction: 0.80, restitution: 0, linearDamping: 0 });
    // Low-friction slider: combined friction = (0.80 + 0.0) / 2 = 0.40 < tan(30°)=0.5774 -> a = g*(0.5 - 0.4*0.866) = 1.507 m/s^2 -> s(0.5s) = 188 mm
    fricWorld.addBody({ id: 'slide', mesh: boxMeshMm(0, 150, 20, 40, 40, 40), kind: 'dynamic', friction: 0.0, restitution: 0, linearDamping: 0 });
    for (let f = 0; f < 30; f++) fricWorld.step(1 / 60); // 0.50 s
    const holdDx = fricWorld.poses().get('hold')!.t[0]!;
    const slideDx = fricWorld.poses().get('slide')!.t[0]!;
    expect(Math.abs(holdDx)).toBeLessThan(2);
    const expectedSlideMm = 0.5 * 9.81 * (sin30 - 0.40 * cos30) * 0.5 * 0.5 * 1000; // ~188.4 mm
    expect(slideDx).toBeGreaterThan(expectedSlideMm * 0.85);
    expect(slideDx).toBeLessThan(expectedSlideMm * 1.15);
    fricWorld.dispose();
  });

  it('enforces revolute joint limits (0..110 deg) even under continuous motor torque', async () => {
    const world = await createPhysicsWorld({ gravity: [0, 0, 0] });
    world.addBody({ id: 'frame', mesh: boxMeshMm(0, 0, 0, 40, 40, 20), kind: 'fixed' });
    world.addBody({ id: 'door', mesh: boxMeshMm(25, 0, 0, 50, 10, 20), kind: 'dynamic', density: 7850 });
    const maxRad = (110 * Math.PI) / 180;
    world.addJoint({
      id: 'hinge',
      kind: 'revolute',
      bodyA: 'frame',
      bodyB: 'door',
      anchorMm: [0, 0, 0],
      axis: [0, 0, 1],
      limits: [0, maxRad],
    });

    const doorAngleDeg = () => {
      const r = world.poses().get('door')!.r;
      // Rotation around +Z: r[0] = cos(theta), r[3] = sin(theta)
      return (Math.atan2(r[3]!, r[0]!) * 180) / Math.PI;
    };

    // Drive forward at +60 RPM (2*pi rad/s) for 1.5 s (would spin 540 deg if unconstrained)
    world.setMotorVelocity('hinge', 2 * Math.PI, 40);
    for (let f = 0; f < 90; f++) world.step(1 / 60);
    const openDeg = doorAngleDeg();
    expect(openDeg).toBeGreaterThan(107);
    expect(openDeg).toBeLessThan(113);

    // Reverse at -60 RPM for 1.5 s -> must stop at 0 deg
    world.setMotorVelocity('hinge', -2 * Math.PI, 40);
    for (let f = 0; f < 90; f++) world.step(1 / 60);
    const closedDeg = doorAngleDeg();
    expect(closedDeg).toBeGreaterThan(-3);
    expect(closedDeg).toBeLessThan(3);

    world.dispose();
  });
});
