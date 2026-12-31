// Persistent per-document and per-part Rapier3D physics settings stored in `doc.motion.physics`.
// Replaces name-based regex heuristics with material-preset defaults (density, friction, restitution)
// plus user overrides saved directly in the .ckpart file.
import { materialPhysics, type MaterialDef } from '../materials';
import type { MotionDoc } from '@kit/motion';

export interface PhysicsPartSettings {
  fixed?: boolean;
  /** kg/m³ */
  density?: number;
  /** dimensionless (0..2) */
  friction?: number;
  /** coefficient of restitution (0..1) */
  restitution?: number;
  /** Override automatic concavity detection (true = decompose, false = single hull). */
  concave?: boolean;
}

export interface PhysicsDocSettings {
  gravity?: boolean;
  ground?: boolean;
  useMates?: boolean;
  slowMo?: boolean;
  motorRpm?: number;
  parts?: Record<string, PhysicsPartSettings>;
}

export interface ResolvedPartPhysics {
  fixed: boolean;
  density: number;
  friction: number;
  restitution: number;
  concave?: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const finiteNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

function sanitizePart(raw: unknown): PhysicsPartSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: PhysicsPartSettings = {};
  if (typeof r.fixed === 'boolean') out.fixed = r.fixed;
  const density = finiteNum(r.density);
  if (density !== undefined && density > 0) out.density = clamp(density, 1, 50000);
  const friction = finiteNum(r.friction);
  if (friction !== undefined && friction >= 0) out.friction = clamp(friction, 0, 2);
  const restitution = finiteNum(r.restitution);
  if (restitution !== undefined && restitution >= 0) out.restitution = clamp(restitution, 0, 1);
  if (typeof r.concave === 'boolean') out.concave = r.concave;
  return Object.keys(out).length ? out : null;
}

/** Read and sanitize `doc.motion.physics` from a MotionDoc (defensive against hand-edited or partial JSON). */
export function readPhysicsSettings(motion: unknown): PhysicsDocSettings {
  if (!motion || typeof motion !== 'object') return {};
  const raw = (motion as Record<string, unknown>).physics;
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: PhysicsDocSettings = {};
  if (typeof r.gravity === 'boolean') out.gravity = r.gravity;
  if (typeof r.ground === 'boolean') out.ground = r.ground;
  if (typeof r.useMates === 'boolean') out.useMates = r.useMates;
  if (typeof r.slowMo === 'boolean') out.slowMo = r.slowMo;
  const rpm = finiteNum(r.motorRpm);
  if (rpm !== undefined) out.motorRpm = clamp(rpm, -120, 120);
  if (r.parts && typeof r.parts === 'object') {
    const parts: Record<string, PhysicsPartSettings> = {};
    for (const [id, v] of Object.entries(r.parts as Record<string, unknown>)) {
      const p = sanitizePart(v);
      if (p) parts[id] = p;
    }
    if (Object.keys(parts).length) out.parts = parts;
  }
  return out;
}

/** Write `physics` settings back onto `MotionDoc` without disturbing drivers, studies, poses, or cached solves. */
export function withPhysicsSettings(motion: MotionDoc, next: PhysicsDocSettings): MotionDoc {
  const clean = readPhysicsSettings({ physics: next });
  const copy: MotionDoc = { ...motion };
  if (Object.keys(clean).length) copy.physics = clean;
  else delete copy.physics;
  return copy;
}

/** Resolve effective physics parameters for one part: material catalogue defaults + any saved .ckpart override. */
export function resolvePartPhysics(
  partMaterial: string | null | undefined,
  docMaterial: string | null | undefined,
  saved: PhysicsPartSettings | undefined,
  defaultFixed: boolean,
  customMaterials?: MaterialDef[],
): ResolvedPartPhysics {
  const mat = materialPhysics(partMaterial || docMaterial || undefined, customMaterials);
  const fixed = saved?.fixed ?? defaultFixed;
  return {
    fixed,
    density: saved?.density ?? mat.density,
    friction: saved?.friction ?? mat.friction,
    // Fixed parts default to restitution 1.0 (with Multiply combine rule) unless explicitly overridden,
    // so a dynamic part's own restitution directly governs its bounce against a rigid floor/court.
    restitution: saved?.restitution ?? (fixed ? 1.0 : mat.restitution),
    ...(saved?.concave !== undefined ? { concave: saved.concave } : {}),
  };
}
