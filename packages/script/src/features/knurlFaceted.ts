// The faceted method of knurl(): one `knurlBand` feature, the diamond or pyramid surface built directly as faces by the kernel and cut in a single
// boolean (docs/knurl-band.md in the kernel). Kept apart from knurl.ts, which validates the options and calls this.
import type { PartBuilder } from '../recorder';

/** The checked numbers of a faceted knurl (all plain numbers: knurl() has resolved variables). */
export interface FacetedKnurl {
  axis: 'x' | 'y' | 'z';
  center: [number, number];
  radius: number;
  /** radius at `to`: a cone or frustum (left out for a cylinder) */
  radius2?: number;
  from: number;
  to: number;
  pattern: 'diamond' | 'pyramid';
  count: number;
  depth: number;
  /** included angle of the V in degrees */
  angle?: number;
  /** round grooves (cylinders only), `width` across at the surface */
  profile?: 'round';
  width?: number;
  helixAngle?: number;
  ringPitch?: number;
}

/** Record the knurlBand feature as one step. */
export function facetedKnurl(part: PartBuilder, line: number, k: FacetedKnurl): PartBuilder {
  part.steps.push({ line, label: 'knurl', run: (ctx) => {
    const id = ctx.nextId();
    const f: Record<string, unknown> = {
      type: 'knurlBand', id, axis: k.axis, center: k.center, radius: k.radius, from: k.from, to: k.to,
      pattern: k.pattern, count: k.count, depth: k.depth,
    };
    if (k.profile) { f.profile = k.profile; f.width = k.width; } else f.angle = k.angle;
    if (k.radius2 !== undefined) f.radius2 = k.radius2;
    if (k.pattern === 'diamond') f.helixAngle = k.helixAngle;
    else f.ringPitch = k.ringPitch;
    ctx.lastFeature = id; ctx.lastSketch = null;
    return [{ op: 'add', feature: f }];
  } });
  return part;
}

/** Whether the kernel's band can make these round grooves: at least a half circle wide, 6 or more round, and for a pyramid rings at least 1.25 widths apart
 *  (a band of `length` holds max(1, floor(length / ringPitch)) of them). Otherwise they are cut as grooves. */
export function roundBandBuilds(k: { pattern: string; count: number; depth: number; width: number; length: number; ringPitch: number }): boolean {
  if (k.width < 2 * k.depth || k.count < 6) return false;
  return k.pattern !== 'pyramid' || k.length / Math.max(1, Math.floor(k.length / k.ringPitch)) > k.width * 1.25;
}

/** Why the faceted method cannot build these options, or null. */
export function facetedRefusal(pattern: string, profile: string, halfCircle: boolean): string | null {
  if (pattern === 'straight') return `method 'faceted' is for diamond and pyramid; straight grooves are one cut already`;
  if (profile === 'round' && !halfCircle) return `method 'faceted' needs a round groove at least twice as wide as it is deep; use method: 'boolean' for a narrower one`;
  return null;
}
