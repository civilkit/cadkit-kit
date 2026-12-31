// Engine-agnostic rigid-body physics types for CivilKit CAD.
// All spatial inputs and output poses use CivilKit world units (millimetres, Z-up).
// Kept decoupled from Rapier so alternative solvers (e.g. a future native Rust MBD or Chrono-WASM backend) can plug in behind the same API.

export type Vec3 = [number, number, number];

/** Row-major 3x3 rotation + translation in mm, matching @kit/motion `Rigid`. */
export interface RigidPose {
  r: number[];
  t: number[];
  /** Optional 3x3 row-major normal matrix (inverse-transpose of r when squished/stretched). */
  n?: number[];
}

export interface PhysicsBodyMesh {
  positions: Float32Array | number[];
  indices?: Uint32Array | number[];
}

export type PhysicsBodyKind = 'dynamic' | 'fixed' | 'kinematic';

export interface PhysicsBodySpec {
  id: string;
  mesh: PhysicsBodyMesh;
  kind?: PhysicsBodyKind;
  /** Density in kg/m³ (default 2700 — aluminium). Ignored for fixed bodies. */
  density?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  /** Elastic impact squish compliance (0 = rigid, ~0.35 = pressurized ball, ~0.6 = soft/pressureless). */
  softness?: number;
  /** Override automatic concavity detection for dynamic bodies (undefined = auto-detect). */
  concave?: boolean;
}

export type PhysicsJointKind = 'revolute' | 'prismatic' | 'spherical' | 'fixed';

export interface PhysicsJointSpec {
  id: string;
  kind: PhysicsJointKind;
  bodyA: string;
  bodyB: string;
  /** Anchor point in CAD world space (mm). */
  anchorMm: Vec3;
  /** Axis unit vector in CAD world space (for revolute / prismatic). */
  axis?: Vec3;
  /** Optional limits: radians for revolute, mm for prismatic. */
  limits?: [number, number];
  /** Optional motor target velocity (rad/s for revolute, mm/s for prismatic). */
  motorVelocity?: number;
  motorMaxForce?: number;
}

export interface PhysicsWorldOptions {
  /** Gravity in m/s² (default [0, 0, -9.81] for CivilKit's Z-up world). */
  gravity?: Vec3;
  /** Optional horizontal ground plane at Z = groundZMm (in mm). Set null/undefined to disable. */
  groundZMm?: number | null;
  /** Optional ground plane at Y = groundYMm (in mm) for Y-up assemblies. */
  groundYMm?: number | null;
  /** Fixed simulation timestep in seconds (default 1/60). */
  timestepSec?: number;
  /** Disable body-vs-body collisions among added bodies (keep ground collisions). Recommended for mated CAD assemblies with pin-in-hole clearances. */
  disableInternalCollisions?: boolean;
}

export interface PhysicsWorldHandle {
  readonly backend: 'rapier3d';
  addBody(spec: PhysicsBodySpec): boolean;
  addJoint(spec: PhysicsJointSpec): boolean;
  setGravity(gravity: Vec3): void;
  setBodyKind(id: string, kind: PhysicsBodyKind): void;
  /** Update motor target velocity (rad/s for revolute, mm/s for prismatic) on a joint by id. */
  setMotorVelocity(jointId: string, velocity: number, maxForce?: number): void;
  /** Advance simulation by dtSec (clamped internally for stability). */
  step(dtSec?: number): void;
  /** Scale simulation time (e.g. 0.25 for 4x slow-motion inspection). */
  setTimeScale?(scale: number): void;
  /** Current per-body delta poses (mm, row-major 3x3) ready for CivilKit's viewport pose map. */
  poses(): Map<string, RigidPose>;
  /** True when all dynamic bodies have come to rest (linear & angular velocity near zero). */
  isSettled?(): boolean;
  /** Total mass in kg of a body (null if not found). */
  bodyMassKg?(id: string): number | null;
  /** Number of colliders attached to a body (>1 for decomposed concave bodies). */
  colliderCount?(id: string): number;
  /** Reset all bodies back to their initial CAD placements with zero velocity. */
  reset(): void;
  /** Free underlying WASM memory. */
  dispose(): void;
}
