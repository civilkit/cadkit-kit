import { describe, expect, it } from 'vitest';
import { createPhysicsWorld, decomposeConcaveMesh, isMeshConcave, signedMeshVolumeM3 } from './index';

/** Build an indexed closed box mesh in mm (outward-facing CCW triangles). */
function boxMeshMm(
  x0: number, x1: number,
  y0: number, y1: number,
  z0: number, z1: number,
): { positions: Float32Array; indices: Uint32Array } {
  const positions = new Float32Array([
    x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, // 0..3 bottom (z0)
    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, // 4..7 top (z1)
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, // bottom (-Z)
    4, 5, 6, 4, 6, 7, // top (+Z)
    0, 1, 5, 0, 5, 4, // front (-Y)
    2, 3, 7, 2, 7, 6, // back (+Y)
    0, 4, 7, 0, 7, 3, // left (-X)
    1, 2, 6, 1, 6, 5, // right (+X)
  ]);
  return { positions, indices };
}

/**
 * Build a closed concave U-bracket mesh in mm:
 * Outer footprint: X in [-50, 50] (100 mm), Y in [-30, 30] (60 mm), Z in [0, 60] (60 mm).
 * Open top slot: X in [-20, 20] (40 mm), Y in [-30, 30], Z in [20, 60] (40 mm deep).
 * Exact hand-worked volume = 100*60*60 - 40*60*40 = 360,000 - 96,000 = 264,000 mm³ = 2.64e-4 m³.
 */
function uBracketMeshMm(): { positions: Float32Array; indices: Uint32Array } {
  // 2D U-profile in XZ (8 vertices CCW in XZ, extruded along Y from -30 to +30):
  const prof: Array<[number, number]> = [
    [-50, 0], [50, 0], [50, 60], [20, 60], [20, 20], [-20, 20], [-20, 60], [-50, 60],
  ];
  const n = prof.length;
  const pos: number[] = [];
  for (const [x, z] of prof) pos.push(x, -30, z); // 0..7 front (y=-30)
  for (const [x, z] of prof) pos.push(x, 30, z);  // 8..15 back (y=+30)

  const idx: number[] = [];
  // Triangulate U-profile as 3 non-overlapping quads: base (0,1,4,5), right arm (1,2,3,4), left arm (0,5,6,7)
  // Front face (y = -30, outward normal -Y -> CCW looking from -Y is CW in XZ):
  const frontTris: Array<[number, number, number]> = [
    [0, 1, 4], [0, 4, 5],
    [1, 2, 3], [1, 3, 4],
    [0, 5, 6], [0, 6, 7],
  ];
  for (const [a, b, c] of frontTris) {
    idx.push(a, b, c);
    idx.push(a + n, c + n, b + n); // back face (y = +30, outward normal +Y)
  }
  // Side perimeter quads
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, i + n, j + n, i, j + n, j);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** Build a UV sphere mesh in mm. */
function sphereMeshMm(cx: number, cy: number, cz: number, r: number): { positions: Float32Array } {
  const pts: number[] = [];
  for (let i = 0; i <= 12; i++) {
    const th = (i / 12) * Math.PI;
    for (let j = 0; j < 16; j++) {
      const ph = (j / 16) * 2 * Math.PI;
      pts.push(
        cx + r * Math.sin(th) * Math.cos(ph),
        cy + r * Math.sin(th) * Math.sin(ph),
        cz + r * Math.cos(th),
      );
    }
  }
  return { positions: new Float32Array(pts) };
}

describe('concave convex decomposition (hand-worked figures)', () => {
  it('distinguishes a convex box from a concave U-bracket and preserves exact volume', () => {
    const box = boxMeshMm(-50, 50, -30, 30, -30, 30);
    const boxVertsM = new Float32Array(box.positions.map((v) => v * 0.001));
    expect(isMeshConcave(boxVertsM, box.indices, [0.05, 0.03, 0.03])).toBe(false);

    const u = uBracketMeshMm();
    // Center in metres: centroid of AABB is (0, 0, 0.03)
    const uVertsM = new Float32Array(u.positions.length);
    for (let i = 0; i < u.positions.length; i += 3) {
      uVertsM[i] = u.positions[i]! * 0.001;
      uVertsM[i + 1] = u.positions[i + 1]! * 0.001;
      uVertsM[i + 2] = u.positions[i + 2]! * 0.001 - 0.03;
    }
    expect(isMeshConcave(uVertsM, u.indices, [0.05, 0.03, 0.03])).toBe(true);

    // Hand-worked volume: 100*60*60 - 40*60*40 = 264,000 mm³ = 2.64e-4 m³
    const vol = Math.abs(signedMeshVolumeM3(uVertsM, u.indices));
    expect(vol).toBeCloseTo(2.64e-4, 6);

    const decomp = decomposeConcaveMesh(uVertsM, u.indices, [0.05, 0.03, 0.03], 16);
    expect(decomp).not.toBeNull();
    expect(decomp!.boxes.length).toBeGreaterThanOrEqual(3);
    expect(decomp!.meshVolumeM3).toBeCloseTo(2.64e-4, 6);
  });

  it('lets a dynamic ball drop inside a dynamic concave U-bracket cavity and preserves mass = rho * V', async () => {
    const world = await createPhysicsWorld({ gravity: [0, 0, -9.81], groundZMm: 0 });
    const u = uBracketMeshMm();
    // Aluminium 6061 (2700 kg/m³): expected mass = 2700 * 2.64e-4 = 0.7128 kg
    world.addBody({ id: 'bracket', mesh: u, kind: 'dynamic', density: 2700, restitution: 0.1 });
    expect(world.colliderCount?.('bracket')).toBeGreaterThanOrEqual(3);
    expect(world.bodyMassKg?.('bracket')).toBeCloseTo(0.7128, 3);

    // Drop a 20 mm diameter (r = 10 mm) ball straight into the 40 mm wide slot (floor at Z=20, rim at Z=60)
    const ball = sphereMeshMm(0, 0, 90, 10);
    world.addBody({ id: 'ball', mesh: ball, kind: 'dynamic', density: 2700, restitution: 0.1 });

    for (let i = 0; i < 120; i++) world.step(1 / 60);
    const ballPose = world.poses().get('ball')!;
    const ballZ = 90 + ballPose.t[2]!;
    // With a single convex hull, the ball would be stuck ON TOP of the Z=60 rim (ballZ >= 70 mm).
    // With convex decomposition, it falls INSIDE the slot and rests on the Z=20 interior floor (ballZ ≈ 30 mm)!
    expect(ballZ).toBeLessThan(42);
    expect(ballZ).toBeGreaterThan(22);

    world.dispose();
  });
});
