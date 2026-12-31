import { decomposeConcaveMesh, isMeshConcave, signedMeshVolumeM3 } from './decompose';
import { loadRapier, type RapierModule } from './loader';
import type {
  PhysicsBodyKind,
  PhysicsBodySpec,
  PhysicsJointSpec,
  PhysicsWorldHandle,
  PhysicsWorldOptions,
  RigidPose,
  Vec3,
} from './types';

const MM_TO_M = 0.001;
const M_TO_MM = 1000;
const MAX_STEP_DT = 1 / 20;

interface TrackedBody {
  id: string;
  body: import('@dimforge/rapier3d-compat').RigidBody;
  /** Initial centroid in metres (world space). */
  c0: Vec3;
  /** Half-extents in metres. */
  halfM: Vec3;
  kind: PhysicsBodyKind;
  /** Elastic impact squish compliance (0 = rigid). */
  softness: number;
  prevVz: number;
  /** Current vertical compression fraction (0 = undeformed, >0 = squished flat along Z). */
  squash: number;
  squashVel: number;
}

function quatToRowMajor3x3(qx: number, qy: number, qz: number, qw: number): number[] {
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

function meshBoundsM(positions: Float32Array | number[]): {
  min: Vec3;
  max: Vec3;
  center: Vec3;
  half: Vec3;
  count: number;
} | null {
  const n = Math.floor(positions.length / 3);
  if (n < 3) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3]! * MM_TO_M;
    const y = positions[i * 3 + 1]! * MM_TO_M;
    const z = positions[i * 3 + 2]! * MM_TO_M;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) return null;
  const cx = 0.5 * (minX + maxX);
  const cy = 0.5 * (minY + maxY);
  const cz = 0.5 * (minZ + maxZ);
  return {
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    center: [cx, cy, cz],
    half: [
      Math.max(0.001, 0.5 * (maxX - minX)),
      Math.max(0.001, 0.5 * (maxY - minY)),
      Math.max(0.001, 0.5 * (maxZ - minZ)),
    ],
    count: n,
  };
}

function detectSphereRadius(localVerts: Float32Array, n: number, halfM: Vec3): number | null {
  const r = (halfM[0] + halfM[1] + halfM[2]) / 3;
  if (r <= 0.001) return null;
  if (
    Math.abs(halfM[0] - r) > r * 0.02 ||
    Math.abs(halfM[1] - r) > r * 0.02 ||
    Math.abs(halfM[2] - r) > r * 0.02
  ) {
    return null;
  }
  const stride = Math.max(1, Math.floor(n / 256));
  const tol = r * 0.035;
  for (let i = 0; i < n; i += stride) {
    const x = localVerts[i * 3]!;
    const y = localVerts[i * 3 + 1]!;
    const z = localVerts[i * 3 + 2]!;
    const d = Math.hypot(x, y, z);
    if (Math.abs(d - r) > tol) return null;
  }
  return r;
}

function isAxisAlignedBox(
  localVerts: Float32Array,
  n: number,
  halfM: Vec3,
  indices: Uint32Array | null,
): boolean {
  if (n < 8) return false;
  const tx = Math.max(1e-4, halfM[0] * 0.015);
  const ty = Math.max(1e-4, halfM[1] * 0.015);
  const tz = Math.max(1e-4, halfM[2] * 0.015);
  const stride = Math.max(1, Math.floor(n / 256));
  for (let i = 0; i < n; i += stride) {
    const x = Math.abs(localVerts[i * 3]!);
    const y = Math.abs(localVerts[i * 3 + 1]!);
    const z = Math.abs(localVerts[i * 3 + 2]!);
    const onFace =
      Math.abs(x - halfM[0]) <= tx ||
      Math.abs(y - halfM[1]) <= ty ||
      Math.abs(z - halfM[2]) <= tz;
    if (!onFace) return false;
  }
  if (indices && indices.length >= 12) {
    const aabbVol = 8 * halfM[0] * halfM[1] * halfM[2];
    const meshVol = Math.abs(signedMeshVolumeM3(localVerts, indices));
    if (aabbVol > 1e-12 && Math.abs(meshVol - aabbVol) > aabbVol * 0.02) {
      return false;
    }
  }
  return true;
}

function buildColliderDescs(
  RAPIER: RapierModule,
  spec: PhysicsBodySpec,
  centerM: Vec3,
  halfM: Vec3,
): import('@dimforge/rapier3d-compat').ColliderDesc[] {
  const pos = spec.mesh.positions;
  const n = Math.floor(pos.length / 3);
  const localVerts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    localVerts[i * 3] = pos[i * 3]! * MM_TO_M - centerM[0];
    localVerts[i * 3 + 1] = pos[i * 3 + 1]! * MM_TO_M - centerM[1];
    localVerts[i * 3 + 2] = pos[i * 3 + 2]! * MM_TO_M - centerM[2];
  }

  const kind = spec.kind ?? 'dynamic';
  const friction = spec.friction ?? 0.55;
  // Fixed bodies default to restitution 1.0 with Multiply combine rule so each dynamic body's
  // own restitution directly controls its bounce height on impact.
  const restitution = spec.restitution ?? (kind === 'fixed' ? 1.0 : 0.25);
  const density = spec.density ?? 2700;

  const configure = (d: import('@dimforge/rapier3d-compat').ColliderDesc, effDensity: number) => {
    d.setFriction(friction);
    d.setRestitution(restitution);
    d.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Multiply);
    if (kind === 'dynamic') d.setDensity(effDensity);
    return d;
  };

  let desc: import('@dimforge/rapier3d-compat').ColliderDesc | null = null;

  const idx =
    spec.mesh.indices && spec.mesh.indices.length >= 3
      ? spec.mesh.indices instanceof Uint32Array
        ? spec.mesh.indices
        : new Uint32Array(spec.mesh.indices)
      : null;

  const sphereR = detectSphereRadius(localVerts, n, halfM);
  if (sphereR !== null) {
    desc = RAPIER.ColliderDesc.ball(sphereR);
  } else if (isAxisAlignedBox(localVerts, n, halfM, idx)) {
    desc = RAPIER.ColliderDesc.cuboid(halfM[0], halfM[1], halfM[2]);
  }

  if (!desc && kind === 'fixed' && idx) {
    try {
      desc = RAPIER.ColliderDesc.trimesh(localVerts, idx);
    } catch {
      desc = null;
    }
  }

  // Convex decomposition for concave dynamic parts (hollow bowls, U-brackets, gears, slotted blocks)
  if (
    !desc &&
    kind === 'dynamic' &&
    idx &&
    idx.length >= 12 &&
    spec.concave !== false &&
    (spec.concave === true || isMeshConcave(localVerts, idx, halfM))
  ) {
    const decomp = decomposeConcaveMesh(localVerts, idx, halfM, 16);
    if (decomp && decomp.boxes.length >= 2) {
      const volScale =
        decomp.meshVolumeM3 > 1e-12 && decomp.boxesVolumeM3 > 1e-12
          ? decomp.meshVolumeM3 / decomp.boxesVolumeM3
          : 1;
      const effDensity = Math.max(1, density * volScale);
      return decomp.boxes.map((b) =>
        configure(
          RAPIER.ColliderDesc.cuboid(b.half[0], b.half[1], b.half[2]).setTranslation(
            b.center[0],
            b.center[1],
            b.center[2],
          ),
          effDensity,
        ),
      );
    }
  }

  if (!desc) {
    // Subsample very dense CAD meshes for fast convex hull generation
    let hullVerts = localVerts;
    if (n > 2048) {
      const stride = Math.ceil(n / 2048);
      const count = Math.ceil(n / stride);
      hullVerts = new Float32Array(count * 3);
      let out = 0;
      for (let i = 0; i < n; i += stride) {
        hullVerts[out++] = localVerts[i * 3]!;
        hullVerts[out++] = localVerts[i * 3 + 1]!;
        hullVerts[out++] = localVerts[i * 3 + 2]!;
      }
    }
    try {
      desc = RAPIER.ColliderDesc.convexHull(hullVerts);
    } catch {
      desc = null;
    }
  }

  if (!desc) {
    desc = RAPIER.ColliderDesc.cuboid(halfM[0], halfM[1], halfM[2]);
  }

  return [configure(desc, density)];
}

/** Lazily load Rapier3D WASM (if not already loaded) and create a CivilKit-compatible rigid-body world. */
export async function createPhysicsWorld(opts: PhysicsWorldOptions = {}): Promise<PhysicsWorldHandle> {
  const RAPIER = await loadRapier();
  const g = opts.gravity ?? [0, 0, -9.81];
  const world = new RAPIER.World({ x: g[0], y: g[1], z: g[2] });
  const fixedDt = opts.timestepSec ?? 1 / 60;
  world.timestep = fixedDt;
  // Higher solver iterations keep closed-loop linkages (e.g. slider-crank) tight with minimal drift
  if (world.integrationParameters) {
    world.integrationParameters.numSolverIterations = 12;
  }

  const disableInternal = opts.disableInternalCollisions === true;
  // Group bit 0 = assembly bodies, bit 1 = ground plane
  const BODY_GROUP = disableInternal ? 0x0001_0002 : 0x0001_ffff;
  const GROUND_GROUP = 0x0002_ffff;

  if (typeof opts.groundZMm === 'number' && Number.isFinite(opts.groundZMm)) {
    const thicknessHalfM = 0.5;
    const groundZ = opts.groundZMm * MM_TO_M - thicknessHalfM;
    const groundDesc = RAPIER.ColliderDesc.cuboid(500, 500, thicknessHalfM)
      .setTranslation(0, 0, groundZ)
      .setFriction(0.65)
      .setRestitution(0.15)
      .setCollisionGroups(GROUND_GROUP);
    world.createCollider(groundDesc);
  }
  if (typeof opts.groundYMm === 'number' && Number.isFinite(opts.groundYMm)) {
    const thicknessHalfM = 0.5;
    const groundY = opts.groundYMm * MM_TO_M - thicknessHalfM;
    const groundDesc = RAPIER.ColliderDesc.cuboid(500, thicknessHalfM, 500)
      .setTranslation(0, groundY, 0)
      .setFriction(0.65)
      .setRestitution(0.15)
      .setCollisionGroups(GROUND_GROUP);
    world.createCollider(groundDesc);
  }

  const bodies = new Map<string, TrackedBody>();
  const joints = new Map<string, { joint: import('@dimforge/rapier3d-compat').ImpulseJoint; kind: PhysicsJointSpec['kind'] }>();
  let accumulator = 0;
  let timeScale = 1.0;
  let disposed = false;

  const updateSquash = (dt: number) => {
    for (const entry of bodies.values()) {
      if (entry.kind !== 'dynamic' || entry.softness <= 0) continue;
      const vz = entry.body.linvel().z;
      const dvz = vz - entry.prevVz;
      entry.prevVz = vz;
      // Detect upward impact impulse on bounce (e.g. hitting the court)
      if (dvz > 0.35) {
        const kick = Math.min(0.45, dvz * entry.softness * 0.16);
        entry.squash = Math.min(0.42, entry.squash + kick);
        entry.squashVel += dvz * entry.softness * 1.4;
      }
      // Damped harmonic spring-back (stiffer for lower softness, softer/slower for higher softness)
      const stiffness = entry.softness > 0.45 ? 260 : 420;
      const damping = entry.softness > 0.45 ? 16 : 22;
      const acc = -stiffness * entry.squash - damping * entry.squashVel;
      entry.squashVel += acc * dt;
      entry.squash += entry.squashVel * dt;
      if (entry.squash < -0.14) { entry.squash = -0.14; entry.squashVel = 0; }
      if (entry.squash > 0.44) { entry.squash = 0.44; entry.squashVel = 0; }
      if (Math.abs(entry.squash) < 1e-4 && Math.abs(entry.squashVel) < 1e-3) {
        entry.squash = 0;
        entry.squashVel = 0;
      }
    }
  };

  const rbDescFor = (kind: PhysicsBodyKind, c0: Vec3, linDamp: number, angDamp: number) => {
    const desc =
      kind === 'fixed'
        ? RAPIER.RigidBodyDesc.fixed()
        : kind === 'kinematic'
          ? RAPIER.RigidBodyDesc.kinematicPositionBased()
          : RAPIER.RigidBodyDesc.dynamic();
    desc.setTranslation(c0[0], c0[1], c0[2]);
    if (kind === 'dynamic') {
      desc.setLinearDamping(linDamp);
      desc.setAngularDamping(angDamp);
      desc.setCcdEnabled(true);
    }
    return desc;
  };

  return {
    backend: 'rapier3d',

    addBody(spec: PhysicsBodySpec): boolean {
      if (disposed || bodies.has(spec.id)) return false;
      const bounds = meshBoundsM(spec.mesh.positions);
      if (!bounds) return false;
      const kind = spec.kind ?? 'dynamic';
      const rb = world.createRigidBody(
        rbDescFor(kind, bounds.center, spec.linearDamping ?? 0.05, spec.angularDamping ?? 0.08),
      );
      const colDescs = buildColliderDescs(RAPIER, spec, bounds.center, bounds.half);
      for (const colDesc of colDescs) {
        colDesc.setCollisionGroups(BODY_GROUP);
        world.createCollider(colDesc, rb);
      }
      bodies.set(spec.id, {
        id: spec.id,
        body: rb,
        c0: bounds.center,
        halfM: bounds.half,
        kind,
        softness: Math.max(0, Math.min(1, spec.softness ?? 0)),
        prevVz: 0,
        squash: 0,
        squashVel: 0,
      });
      return true;
    },

    addJoint(spec: PhysicsJointSpec): boolean {
      if (disposed) return false;
      const a = bodies.get(spec.bodyA);
      const b = bodies.get(spec.bodyB);
      if (!a || !b) return false;
      const ax = spec.anchorMm[0] * MM_TO_M;
      const ay = spec.anchorMm[1] * MM_TO_M;
      const az = spec.anchorMm[2] * MM_TO_M;
      const localA = { x: ax - a.c0[0], y: ay - a.c0[1], z: az - a.c0[2] };
      const localB = { x: ax - b.c0[0], y: ay - b.c0[1], z: az - b.c0[2] };
      const axis = normalize3(spec.axis ?? [0, 0, 1]);
      const axisObj = { x: axis[0], y: axis[1], z: axis[2] };

      let data: import('@dimforge/rapier3d-compat').JointData;
      if (spec.kind === 'revolute') {
        data = RAPIER.JointData.revolute(localA, localB, axisObj);
        if (spec.limits) {
          data.limitsEnabled = true;
          data.limits = [spec.limits[0], spec.limits[1]];
        }
      } else if (spec.kind === 'prismatic') {
        data = RAPIER.JointData.prismatic(localA, localB, axisObj);
        if (spec.limits) {
          data.limitsEnabled = true;
          data.limits = [spec.limits[0] * MM_TO_M, spec.limits[1] * MM_TO_M];
        }
      } else if (spec.kind === 'spherical') {
        data = RAPIER.JointData.spherical(localA, localB);
      } else {
        const idQ = { x: 0, y: 0, z: 0, w: 1 };
        data = RAPIER.JointData.fixed(localA, idQ, localB, idQ);
      }

      const joint = world.createImpulseJoint(data, a.body, b.body, true);
      joint.setContactsEnabled(false);
      if (spec.limits && (spec.kind === 'revolute' || spec.kind === 'prismatic')) {
        const lo = spec.kind === 'prismatic' ? spec.limits[0] * MM_TO_M : spec.limits[0];
        const hi = spec.kind === 'prismatic' ? spec.limits[1] * MM_TO_M : spec.limits[1];
        (joint as import('@dimforge/rapier3d-compat').UnitImpulseJoint).setLimits(lo, hi);
      }
      joints.set(spec.id, { joint, kind: spec.kind });
      if (
        typeof spec.motorVelocity === 'number' &&
        (spec.kind === 'revolute' || spec.kind === 'prismatic')
      ) {
        const vel = spec.kind === 'prismatic' ? spec.motorVelocity * MM_TO_M : spec.motorVelocity;
        (joint as import('@dimforge/rapier3d-compat').UnitImpulseJoint).configureMotorVelocity(
          vel,
          spec.motorMaxForce ?? 20,
        );
      }
      return true;
    },

    setMotorVelocity(jointId: string, velocity: number, maxForce = 50): void {
      if (disposed) return;
      const entry = joints.get(jointId);
      if (!entry || (entry.kind !== 'revolute' && entry.kind !== 'prismatic')) return;
      const vel = entry.kind === 'prismatic' ? velocity * MM_TO_M : velocity;
      (entry.joint as import('@dimforge/rapier3d-compat').UnitImpulseJoint).configureMotorVelocity(vel, maxForce);
      for (const b of bodies.values()) b.body.wakeUp();
    },

    setGravity(gravity: Vec3): void {
      if (disposed) return;
      world.gravity = { x: gravity[0], y: gravity[1], z: gravity[2] };
      for (const b of bodies.values()) b.body.wakeUp();
    },

    setBodyKind(id: string, kind: PhysicsBodyKind): void {
      if (disposed) return;
      const entry = bodies.get(id);
      if (!entry) return;
      entry.kind = kind;
      const rt =
        kind === 'fixed'
          ? RAPIER.RigidBodyType.Fixed
          : kind === 'kinematic'
            ? RAPIER.RigidBodyType.KinematicPositionBased
            : RAPIER.RigidBodyType.Dynamic;
      entry.body.setBodyType(rt, true);
    },

    setTimeScale(scale: number): void {
      if (Number.isFinite(scale) && scale > 0) timeScale = Math.min(2, Math.max(0.05, scale));
    },

    step(dtSec?: number): void {
      if (disposed) return;
      if (dtSec === undefined) {
        world.step();
        updateSquash(fixedDt);
        return;
      }
      const clamped = Math.min(Math.max(0, dtSec), MAX_STEP_DT) * timeScale;
      accumulator += clamped;
      let substeps = 0;
      while (accumulator >= fixedDt && substeps < 4) {
        world.step();
        updateSquash(fixedDt);
        accumulator -= fixedDt;
        substeps++;
      }
    },

    poses(): Map<string, RigidPose> {
      const out = new Map<string, RigidPose>();
      if (disposed) return out;
      for (const entry of bodies.values()) {
        const tr = entry.body.translation();
        const rot = entry.body.rotation();
        const rotM = quatToRowMajor3x3(rot.x, rot.y, rot.z, rot.w);
        const [cx0, cy0, cz0] = entry.c0;
        let r = rotM;
        let n: number[] | undefined;
        let tz = tr.z;
        if (Math.abs(entry.squash) > 1e-4) {
          // Volume-preserving impact squish anchored at bottom contact plane
          const sz = Math.max(0.55, 1 - entry.squash);
          const sxy = 1 / Math.sqrt(sz);
          const invSxy = 1 / sxy;
          const invSz = 1 / sz;
          r = [
            sxy * rotM[0]!, sxy * rotM[1]!, sxy * rotM[2]!,
            sxy * rotM[3]!, sxy * rotM[4]!, sxy * rotM[5]!,
            sz * rotM[6]!, sz * rotM[7]!, sz * rotM[8]!,
          ];
          n = [
            invSxy * rotM[0]!, invSxy * rotM[1]!, invSxy * rotM[2]!,
            invSxy * rotM[3]!, invSxy * rotM[4]!, invSxy * rotM[5]!,
            invSz * rotM[6]!, invSz * rotM[7]!, invSz * rotM[8]!,
          ];
          tz -= entry.halfM[2] * (1 - sz);
        }
        const rcx = r[0]! * cx0 + r[1]! * cy0 + r[2]! * cz0;
        const rcy = r[3]! * cx0 + r[4]! * cy0 + r[5]! * cz0;
        const rcz = r[6]! * cx0 + r[7]! * cy0 + r[8]! * cz0;
        const pose: RigidPose = {
          r,
          t: [(tr.x - rcx) * M_TO_MM, (tr.y - rcy) * M_TO_MM, (tz - rcz) * M_TO_MM],
        };
        if (n) pose.n = n;
        out.set(entry.id, pose);
      }
      return out;
    },

    isSettled(): boolean {
      if (disposed) return true;
      let dynamicCount = 0;
      for (const entry of bodies.values()) {
        if (entry.kind !== 'dynamic') continue;
        dynamicCount++;
        const v = entry.body.linvel();
        const w = entry.body.angvel();
        if (Math.hypot(v.x, v.y, v.z) > 0.06 || Math.hypot(w.x, w.y, w.z) > 0.1) {
          return false;
        }
      }
      return dynamicCount > 0;
    },

    bodyMassKg(id: string): number | null {
      if (disposed) return null;
      const entry = bodies.get(id);
      return entry ? entry.body.mass() : null;
    },

    colliderCount(id: string): number {
      if (disposed) return 0;
      const entry = bodies.get(id);
      return entry ? entry.body.numColliders() : 0;
    },

    reset(): void {
      if (disposed) return;
      accumulator = 0;
      for (const entry of bodies.values()) {
        entry.body.setTranslation({ x: entry.c0[0], y: entry.c0[1], z: entry.c0[2] }, true);
        entry.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        entry.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        entry.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        entry.prevVz = 0;
        entry.squash = 0;
        entry.squashVel = 0;
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      bodies.clear();
      world.free();
    },
  };
}
