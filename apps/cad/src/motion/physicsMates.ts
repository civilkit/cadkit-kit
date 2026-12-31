// Convert CivilKit CAD assembly mates into @kit/physics Rapier3D joint specs.
// Supports connector-based mates (revolute, slider/prismatic, ball/spherical, fastened/fixed, cylindrical)
// and face-based mates (hinge, lock, concentric, slot) using world-space connector frames,
// analytic face geometry (from controller.measure), and component placements.
import type { PhysicsJointKind, PhysicsJointSpec, Vec3 } from '@kit/physics';
import { isConnectorRef } from '../assembly/mateKinds';
import { componentOfName } from '../assembly/model';

export interface MateFrame {
  o: number[];
  x: number[];
  y: number[];
  z: number[];
}

export interface MateComponentFrame {
  id: string;
  place?: MateFrame;
  connectors?: ReadonlyArray<readonly [string, { name?: string } & MateFrame]>;
}

export interface MateFaceGeo {
  surface?: string;
  center?: number[];
  axis?: number[];
  normal?: number[];
  radius?: number;
}

export interface MateFeatureLike {
  id: string;
  type: string;
  kind?: string;
  suppressed?: boolean;
  fixed?: boolean;
  a?: unknown;
  b?: unknown;
  a2?: unknown;
  b2?: unknown;
  c?: unknown;
  d?: unknown;
  flip?: boolean;
  min?: unknown;
  max?: unknown;
  dir?: unknown;
  [k: string]: unknown;
}

export interface MatesToPhysicsOptions {
  /** World-space analytic face geometry keyed by face name (from `controller.measure`). */
  faceGeo?: ReadonlyMap<string, MateFaceGeo> | Record<string, MateFaceGeo>;
  /** Optional set of body IDs present in the physics world; joints referencing missing bodies are skipped. */
  bodyIds?: ReadonlySet<string>;
}

const DEG_TO_RAD = Math.PI / 180;

function toVec3(v: unknown): Vec3 | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const x = v[0], y = v[1], z = v[2];
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return [x, y, z];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function unitVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-9 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function midpoint(a: Vec3 | null, b: Vec3 | null): Vec3 | null {
  if (a && b) return [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
  return a ?? b;
}

function projectOntoAxis(point: Vec3, origin: Vec3, axis: Vec3): Vec3 {
  const dx = point[0] - origin[0];
  const dy = point[1] - origin[1];
  const dz = point[2] - origin[2];
  const t = dx * axis[0] + dy * axis[1] + dz * axis[2];
  return [origin[0] + t * axis[0], origin[1] + t * axis[1], origin[2] + t * axis[2]];
}

function lookupFaceGeo(
  faceGeo: ReadonlyMap<string, MateFaceGeo> | Record<string, MateFaceGeo> | undefined,
  name: string | undefined,
): MateFaceGeo | undefined {
  if (!faceGeo || !name) return undefined;
  return faceGeo instanceof Map ? faceGeo.get(name) : (faceGeo as Record<string, MateFaceGeo>)[name];
}

function mapMateKind(kind: string | undefined): PhysicsJointKind | null {
  switch (kind) {
    case 'revolute':
    case 'hinge':
    case 'concentric':
    case 'cylindrical':
      return 'revolute';
    case 'slider':
    case 'prismatic':
    case 'slot':
      return 'prismatic';
    case 'ball':
    case 'spherical':
      return 'spherical';
    case 'fastened':
    case 'fixed':
    case 'lock':
      return 'fixed';
    default:
      return null;
  }
}

interface ResolvedRef {
  compId: string;
  /** World-space connector frame if resolved from `comp.connectors`, else undefined. */
  connFrame?: MateFrame;
  /** World-space component placement fallback. */
  place?: MateFrame;
  /** Face name if this ref was a face string. */
  faceName?: string;
  /** Analytic world-space face geometry if available. */
  geo?: MateFaceGeo;
}

function resolveMateRef(
  ref: unknown,
  compMap: ReadonlyMap<string, MateComponentFrame>,
  insertIdSet: ReadonlySet<string>,
  faceGeo: ReadonlyMap<string, MateFaceGeo> | Record<string, MateFaceGeo> | undefined,
): ResolvedRef | null {
  if (isConnectorRef(ref)) {
    const compId = typeof ref.component === 'string' ? ref.component : '';
    if (!compId) return null;
    const comp = compMap.get(compId);
    const entry = comp?.connectors?.find((e) => e[0] === ref.id);
    return { compId, connFrame: entry?.[1], place: comp?.place };
  }
  if (typeof ref === 'string' && ref.length > 0) {
    // Encoded connector string `compId:connId` (no `@` face suffix)
    if (!ref.includes('@') && ref.includes(':')) {
      const idx = ref.indexOf(':');
      const compId = ref.slice(0, idx);
      const connId = ref.slice(idx + 1);
      if (compId && insertIdSet.has(compId)) {
        const comp = compMap.get(compId);
        const entry = comp?.connectors?.find((e) => e[0] === connId);
        return { compId, connFrame: entry?.[1], place: comp?.place };
      }
    }
    let compId = insertIdSet.has(ref) ? ref : componentOfName(ref, insertIdSet);
    if (!compId && ref.includes('@')) {
      const base = ref.split('|')[0]!.replace(/#\d+$/, '');
      const matches = [...base.matchAll(/@([A-Za-z0-9_-]+)\.\d+/g)];
      for (let i = matches.length - 1; i >= 0; i--) {
        const candidate = matches[i]![1]!;
        if (insertIdSet.has(candidate)) { compId = candidate; break; }
      }
    }
    if (!compId) return null;
    const comp = compMap.get(compId);
    return {
      compId,
      place: comp?.place,
      faceName: ref,
      geo: lookupFaceGeo(faceGeo, ref),
    };
  }
  return null;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\0${b}` : `${b}\0${a}`;
}

/** Collect face reference strings from active physics-convertible mates (including `limits` mates) that need analytic face geometry. */
export function mateFaceNamesForPhysics(features: readonly MateFeatureLike[]): string[] {
  const names = new Set<string>();
  for (const f of features) {
    if (f.type !== 'mate' || f.suppressed === true) continue;
    if (!mapMateKind(f.kind) && f.kind !== 'limits') continue;
    for (const key of ['a', 'b', 'a2', 'b2'] as const) {
      const v = f[key];
      if (typeof v === 'string' && v.includes('@')) names.add(v);
    }
  }
  return [...names];
}

/** IDs of active `insertPart` features marked `fixed: true` in the CAD assembly. */
export function fixedComponentIds(features: readonly MateFeatureLike[]): string[] {
  const out: string[] = [];
  for (const f of features) {
    if (f.type === 'insertPart' && f.suppressed !== true && f.fixed === true && f.id) {
      out.push(f.id);
    }
  }
  return out;
}

/**
 * Extract `@kit/physics` Rapier3D joint specs from CivilKit CAD assembly mate features.
 * World-space `anchorMm` and `axis` are derived from:
 * 1. Evaluated world-space mate connector frames (`component.connectors`),
 * 2. Analytic world-space face geometry (`opts.faceGeo`, e.g. cylinder axis/center from `controller.measure`),
 * 3. Assembled component placements (`component.place`) as fallback.
 */
export function matesToPhysicsJoints(
  features: readonly MateFeatureLike[],
  components: readonly MateComponentFrame[],
  opts: MatesToPhysicsOptions = {},
): PhysicsJointSpec[] {
  const compMap = new Map<string, MateComponentFrame>();
  const insertIdSet = new Set<string>();
  for (const c of components) {
    if (!c.id) continue;
    compMap.set(c.id, c);
    insertIdSet.add(c.id);
  }
  for (const f of features) {
    if (f.type === 'insertPart' && f.id) insertIdSet.add(f.id);
  }

  // Track body pairs already constrained by a primary revolute/fixed mate so redundant `concentric` mates don't duplicate joints.
  const primaryPairs = new Set<string>();
  for (const f of features) {
    if (f.type !== 'mate' || f.suppressed === true) continue;
    if (f.kind !== 'hinge' && f.kind !== 'revolute' && f.kind !== 'fastened' && f.kind !== 'fixed' && f.kind !== 'lock') continue;
    const ra = resolveMateRef(f.a, compMap, insertIdSet, opts.faceGeo);
    const rb = resolveMateRef(f.b, compMap, insertIdSet, opts.faceGeo);
    if (ra && rb && ra.compId !== rb.compId) primaryPairs.add(pairKey(ra.compId, rb.compId));
  }

  const fixedSet = new Set(fixedComponentIds(features));
  const out: PhysicsJointSpec[] = [];

  for (const f of features) {
    if (f.type !== 'mate' || f.suppressed === true) continue;
    const kind = mapMateKind(f.kind);
    if (!kind) continue;

    const ra = resolveMateRef(f.a, compMap, insertIdSet, opts.faceGeo);
    const rb = resolveMateRef(f.b, compMap, insertIdSet, opts.faceGeo);
    if (!ra || !rb || ra.compId === rb.compId) continue;

    if (opts.bodyIds && (!opts.bodyIds.has(ra.compId) || !opts.bodyIds.has(rb.compId))) continue;
    if (f.kind === 'concentric' && primaryPairs.has(pairKey(ra.compId, rb.compId))) continue;

    const explicitDir = toVec3(f.dir);
    let anchorMm: Vec3;
    let axis: Vec3 | undefined;

    if (ra.connFrame || rb.connFrame) {
      // Connector-based mate: kernel evaluates connector frames directly in world mm.
      const primary = ra.connFrame ?? rb.connFrame!;
      // When both connectors exist, frameB.o reflects any mate offset applied to B relative to A.
      const anchorFrame = ra.connFrame && rb.connFrame ? rb.connFrame : primary;
      anchorMm = toVec3(anchorFrame.o) ?? toVec3(primary.o) ?? [0, 0, 0];
      if (kind === 'revolute' || kind === 'prismatic') {
        const rawAxis = explicitDir ?? toVec3(primary.z) ?? toVec3(rb.connFrame?.z) ?? [0, 0, 1];
        axis = unitVec3(rawAxis);
      }
    } else if (ra.geo || rb.geo) {
      // Face-based mate with analytic face geometry.
      const ga = ra.geo;
      const gb = rb.geo;
      if (kind === 'revolute') {
        const cyl = (ga?.axis ? ga : undefined) ?? (gb?.axis ? gb : undefined);
        const rawAxis =
          explicitDir ??
          toVec3(cyl?.axis) ??
          toVec3(ga?.normal) ??
          toVec3(gb?.normal) ??
          toVec3(ra.place?.z) ??
          toVec3(rb.place?.z) ??
          [0, 0, 1];
        axis = unitVec3(rawAxis);
        let baseAnchor =
          toVec3(cyl?.center) ??
          toVec3(ga?.center) ??
          toVec3(gb?.center) ??
          midpoint(toVec3(ra.place?.o), toVec3(rb.place?.o)) ??
          [0, 0, 0];
        // If a hinge stop face (a2 or b2) has a center, project it onto the shaft axis.
        const stopName = typeof f.a2 === 'string' ? f.a2 : typeof f.b2 === 'string' ? f.b2 : undefined;
        const stopCenter = toVec3(lookupFaceGeo(opts.faceGeo, stopName)?.center);
        if (stopCenter) baseAnchor = projectOntoAxis(stopCenter, baseAnchor, axis);
        anchorMm = baseAnchor;
      } else if (kind === 'prismatic') {
        // For `slot` mates (pin cylinder in planar slot wall), travel direction is cross(pinAxis, wallNormal).
        let slotAxis: Vec3 | null = null;
        if (f.kind === 'slot') {
          const pinAxis = toVec3(ga?.axis) ?? toVec3(gb?.axis);
          const wallNorm = toVec3(ga?.normal) ?? toVec3(gb?.normal);
          if (pinAxis && wallNorm) {
            const c = cross3(pinAxis, wallNorm);
            if (Math.hypot(c[0], c[1], c[2]) > 1e-5) slotAxis = unitVec3(c);
          }
        }
        const rawAxis =
          explicitDir ??
          slotAxis ??
          toVec3(ga?.axis) ??
          toVec3(gb?.axis) ??
          toVec3(ga?.normal) ??
          toVec3(gb?.normal) ??
          toVec3(ra.place?.z) ??
          toVec3(rb.place?.z) ??
          [0, 0, 1];
        axis = unitVec3(rawAxis);
        anchorMm =
          toVec3(ga?.center) ??
          toVec3(gb?.center) ??
          midpoint(toVec3(ra.place?.o), toVec3(rb.place?.o)) ??
          [0, 0, 0];
      } else if (kind === 'spherical') {
        const sph = (ga?.surface === 'sphere' ? ga : undefined) ?? (gb?.surface === 'sphere' ? gb : undefined);
        anchorMm =
          toVec3(sph?.center) ??
          midpoint(toVec3(ga?.center), toVec3(gb?.center)) ??
          midpoint(toVec3(ra.place?.o), toVec3(rb.place?.o)) ??
          [0, 0, 0];
      } else {
        anchorMm =
          midpoint(toVec3(ga?.center), toVec3(gb?.center)) ??
          midpoint(toVec3(ra.place?.o), toVec3(rb.place?.o)) ??
          [0, 0, 0];
      }
    } else {
      // Fallback: derive from assembled component placements.
      const oa = toVec3(ra.place?.o);
      const ob = toVec3(rb.place?.o);
      anchorMm =
        kind === 'fixed' || kind === 'spherical'
          ? (midpoint(oa, ob) ?? [0, 0, 0])
          : (oa ?? ob ?? [0, 0, 0]);
      if (kind === 'revolute' || kind === 'prismatic') {
        const rawAxis = explicitDir ?? toVec3(ra.place?.z) ?? toVec3(rb.place?.z) ?? [0, 0, 1];
        axis = unitVec3(rawAxis);
      }
    }

    let limits: [number, number] | undefined;
    if (
      (kind === 'revolute' || kind === 'prismatic') &&
      typeof f.min === 'number' &&
      Number.isFinite(f.min) &&
      typeof f.max === 'number' &&
      Number.isFinite(f.max) &&
      f.min <= f.max
    ) {
      limits = kind === 'revolute' ? [f.min * DEG_TO_RAD, f.max * DEG_TO_RAD] : [f.min, f.max];
    }

    // Put the fixed/parent body as bodyA and the moving/child body as bodyB so Rapier's positive
    // joint coordinate (+q around +axis, rotating bodyB relative to bodyA) matches the mate solver's
    // right-handed anticlockwise convention.
    const swapFixed = fixedSet.has(rb.compId) && !fixedSet.has(ra.compId);
    const bodyA = swapFixed ? rb.compId : ra.compId;
    const bodyB = swapFixed ? ra.compId : rb.compId;

    const spec: PhysicsJointSpec = {
      id: f.id,
      kind,
      bodyA,
      bodyB,
      anchorMm,
      ...(axis ? { axis } : {}),
      ...(limits ? { limits } : {}),
    };
    out.push(spec);
  }

  // Apply separate `limits` mates (`kind: 'limits'`, `of: 'angle' | 'distance'`) to matching revolute/prismatic joints.
  // Rapier measures joint position q relative to the assembled start pose (q = 0), so when analytic face geometry
  // is available we offset [min, max] by the assembled angle/distance between the two limit faces.
  const dot3 = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const projPerp = (v: Vec3, axis: Vec3): Vec3 | null => {
    const d = dot3(v, axis);
    const p: Vec3 = [v[0] - d * axis[0], v[1] - d * axis[1], v[2] - d * axis[2]];
    const l = Math.hypot(p[0], p[1], p[2]);
    return l > 1e-6 ? [p[0] / l, p[1] / l, p[2] / l] : null;
  };
  const intersectLimits = (cur: [number, number] | undefined, next: [number, number]): [number, number] => {
    if (!cur) return next;
    const lo = Math.max(cur[0], next[0]);
    const hi = Math.min(cur[1], next[1]);
    return lo <= hi ? [lo, hi] : next;
  };

  for (const f of features) {
    if (f.type !== 'mate' || f.suppressed === true || f.kind !== 'limits') continue;
    const minVal = typeof f.min === 'number' && Number.isFinite(f.min) ? f.min : null;
    const maxVal = typeof f.max === 'number' && Number.isFinite(f.max) ? f.max : null;
    if (minVal === null && maxVal === null) continue;

    const ra = resolveMateRef(f.a, compMap, insertIdSet, opts.faceGeo);
    const rb = resolveMateRef(f.b, compMap, insertIdSet, opts.faceGeo);
    if (!ra || !rb || ra.compId === rb.compId) continue;

    const pk = pairKey(ra.compId, rb.compId);
    const ofKind = f.of === 'distance' ? 'distance' : f.of === 'angle' ? 'angle' : null;

    for (const j of out) {
      if (pairKey(j.bodyA, j.bodyB) !== pk) continue;
      if (j.kind === 'revolute' && (ofKind === 'angle' || ofKind === null)) {
        const rawLo = (minVal ?? -180) * DEG_TO_RAD;
        const rawHi = (maxVal ?? 180) * DEG_TO_RAD;
        let lo = Math.min(rawLo, rawHi);
        let hi = Math.max(rawLo, rawHi);
        const axis = j.axis ?? [0, 0, 1];
        const daRaw = toVec3(ra.geo?.normal) ?? toVec3(ra.geo?.axis);
        const dbRaw = toVec3(rb.geo?.normal) ?? toVec3(rb.geo?.axis);
        if (daRaw && dbRaw) {
          const dOnA = ra.compId === j.bodyA ? daRaw : dbRaw;
          const dOnB = ra.compId === j.bodyA ? dbRaw : daRaw;
          const pA = projPerp(dOnA, axis);
          const pB = projPerp(dOnB, axis);
          if (pA && pB) {
            const theta0 = Math.atan2(dot3(axis, cross3(pA, pB)), dot3(pA, pB));
            if (theta0 >= lo - 1e-4 && theta0 <= hi + 1e-4) {
              lo -= theta0;
              hi -= theta0;
            } else if (-theta0 >= lo - 1e-4 && -theta0 <= hi + 1e-4) {
              // Assembled angle sits on the mirrored side of an unsigned [0..max] limit
              const mLo = -hi - theta0;
              const mHi = -lo - theta0;
              lo = mLo;
              hi = mHi;
            }
          }
        }
        j.limits = intersectLimits(j.limits, [lo, hi]);
      } else if (j.kind === 'prismatic' && (ofKind === 'distance' || ofKind === null)) {
        const rawLo = minVal ?? -1000;
        const rawHi = maxVal ?? 1000;
        let lo = Math.min(rawLo, rawHi);
        let hi = Math.max(rawLo, rawHi);
        const axis = j.axis ?? [0, 0, 1];
        const ca = toVec3(ra.geo?.center);
        const cb = toVec3(rb.geo?.center);
        if (ca && cb) {
          const cOnA = ra.compId === j.bodyA ? ca : cb;
          const cOnB = ra.compId === j.bodyA ? cb : ca;
          const d0 = dot3([cOnB[0] - cOnA[0], cOnB[1] - cOnA[1], cOnB[2] - cOnA[2]], axis);
          if (d0 >= lo - 1e-3 && d0 <= hi + 1e-3) {
            lo -= d0;
            hi -= d0;
          } else if (-d0 >= lo - 1e-3 && -d0 <= hi + 1e-3) {
            const mLo = -hi - d0;
            const mHi = -lo - d0;
            lo = mLo;
            hi = mHi;
          }
        }
        j.limits = intersectLimits(j.limits, [lo, hi]);
      }
    }
  }

  // Relax over-constrained 3D closed loops (e.g. slider-crank with 3 revolutes + 1 prismatic):
  // when a floating body bridges two revolutes and connects to a prismatic slider, turning the
  // slider-end revolute into a spherical (ball) joint removes redundant out-of-plane constraints
  // so the mechanism glides smoothly through 0°/180° dead centres without binding.
  const prismaticBodies = new Set<string>();
  const revoluteCount = new Map<string, number>();
  for (const j of out) {
    if (j.kind === 'prismatic') {
      prismaticBodies.add(j.bodyA);
      prismaticBodies.add(j.bodyB);
    } else if (j.kind === 'revolute') {
      revoluteCount.set(j.bodyA, (revoluteCount.get(j.bodyA) ?? 0) + 1);
      revoluteCount.set(j.bodyB, (revoluteCount.get(j.bodyB) ?? 0) + 1);
    }
  }
  for (const j of out) {
    if (j.kind !== 'revolute' || j.limits) continue;
    const aIsSlider = prismaticBodies.has(j.bodyA) && !fixedSet.has(j.bodyA);
    const bIsSlider = prismaticBodies.has(j.bodyB) && !fixedSet.has(j.bodyB);
    const aIsRod = (revoluteCount.get(j.bodyA) ?? 0) >= 2 && !fixedSet.has(j.bodyA);
    const bIsRod = (revoluteCount.get(j.bodyB) ?? 0) >= 2 && !fixedSet.has(j.bodyB);
    if ((aIsSlider && bIsRod) || (bIsSlider && aIsRod)) {
      j.kind = 'spherical';
      delete j.axis;
    }
  }

  return out;
}

export interface GearCoupling {
  leaderJointId: string;
  followerJointId: string;
  /** Angular velocity ratio: followerVel = leaderVel * ratio (negative for external mesh counter-rotation). */
  ratio: number;
}

/** Extract gear mate couplings between already-resolved revolute physics joints. */
export function gearCouplingsForPhysics(
  features: readonly MateFeatureLike[],
  joints: readonly PhysicsJointSpec[],
): GearCoupling[] {
  const revByBody = new Map<string, string>();
  const insertIdSet = new Set<string>();
  for (const f of features) {
    if (f.type === 'insertPart' && f.id) insertIdSet.add(f.id);
  }
  for (const j of joints) {
    if (j.kind !== 'revolute') continue;
    // Prefer the non-fixed (moving) body as key, or map both bodies
    if (!revByBody.has(j.bodyA)) revByBody.set(j.bodyA, j.id);
    if (!revByBody.has(j.bodyB)) revByBody.set(j.bodyB, j.id);
  }
  const out: GearCoupling[] = [];
  for (const f of features) {
    if (f.type !== 'mate' || f.suppressed === true || f.kind !== 'gear') continue;
    const ra = resolveMateRef(f.a, new Map(), insertIdSet, undefined);
    const rb = resolveMateRef(f.b, new Map(), insertIdSet, undefined);
    if (!ra || !rb || ra.compId === rb.compId) continue;
    const jA = revByBody.get(ra.compId);
    const jB = revByBody.get(rb.compId);
    if (!jA || !jB || jA === jB) continue;
    const rawRatio = typeof f.ratio === 'number' && Number.isFinite(f.ratio) && f.ratio !== 0 ? f.ratio : 1;
    // External spur gears counter-rotate; if `reverse` is false/undefined, negate positive ratio
    const signed = rawRatio > 0 ? -rawRatio : rawRatio;
    out.push({ leaderJointId: jA, followerJointId: jB, ratio: signed });
  }
  return out;
}
