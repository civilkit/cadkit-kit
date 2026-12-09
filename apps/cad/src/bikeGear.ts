// The Bicycle gears and chain wizard's rules: the parameter record with its defaults, the sprocket outline (ISO 606 seating-arc form, no shifting ramps or
// chamfers), the chain path and its link count, the checks that need no kernel, the readout and the ops. Nothing here touches the DOM or the kernel.
// Layout: the sprockets stand upright in the XZ plane (the kernel's 'top' plane, which the app's Z-up view calls the Front plane) with the axles along Y; the
// chainring sits at the origin, the cassette at x = centre distance; every sprocket is a sketch on its own plane (a plane feature offset along Y) extruded
// by its thickness, as a body of its own (a sketch's y runs towards -Z there; the parts are symmetric about the axle line, so it does not show). The chain, when on, lies in the plane of the chainring and
// the chosen sprocket: one open path (a closed loop is refused by the kernel's pattern and sweep) with the link pair copied along it by one curve pattern.
import type { EditOp } from '@ck/session';
import { t } from './i18n';
import { groupOps, wizardGroupName } from './wizardGroup';

export type ChainMode = 'off' | 'simple' | 'links';

export interface BikeParams {
  /** chain pitch (ISO 606: 12.7 mm) */
  pitch: number;
  /** roller diameter (7.75 for the 1/2 x 3/32 in chain) */
  roller: number;
  /** the width between the inner plates (2.38 for 1/2 x 3/32 in) */
  innerWidth: number;
  ring: { on: boolean; teeth: number; thickness: number; bore: number; bcd: number; bolts: number; boltDia: number };
  cassette: { on: boolean; teeth: number[]; thickness: number; spacing: number; bore: number };
  /** the distance between the crank axle and the rear axle */
  centre: number;
  chain: { mode: ChainMode; /** which sprocket of the cassette the chain runs on (index in the list) */ sprocket: number; /** sideways offset of the chainring from the chain line, mm (0: a straight chain) */ lineOffset: number };
}

export const DEFAULT_BIKE: BikeParams = {
  pitch: 12.7, roller: 7.75, innerWidth: 2.38,
  ring: { on: true, teeth: 50, thickness: 2, bore: 90, bcd: 110, bolts: 5, boltDia: 8.5 },
  cassette: { on: true, teeth: [11, 12, 13, 14, 15, 17, 19, 21, 24, 28, 32, 34], thickness: 1.8, spacing: 4.3, bore: 30 },
  centre: 410,
  chain: { mode: 'off', sprocket: 4, lineOffset: 0 },
};

/** The cassette as a range (first to last), the tooth counts a common cassette steps through. */
export const CASSETTE_PRESETS: Array<{ id: string; teeth: number[] }> = [
  { id: '11-34', teeth: [11, 12, 13, 14, 15, 17, 19, 21, 24, 28, 32, 34] },
  { id: '11-28', teeth: [11, 12, 13, 14, 15, 16, 17, 19, 21, 23, 25, 28] },
  { id: '11-25', teeth: [11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 23, 25] },
  { id: '12-32', teeth: [12, 13, 14, 15, 17, 19, 21, 23, 25, 28, 32] },
];

/** More links than this and the live preview takes noticeable time (about 0.1 s a link with plates, rollers and pins, measured); the wizard says so. */
export const LINKS_WARN = 60;

const rad = (d: number): number => (d * Math.PI) / 180;
const r3 = (v: number): number => Math.round(v * 1000) / 1000 + 0;

/** The tooth numbers of a typed list ("11 13 15, 17-19"): whole numbers from 6 to 120 in the order typed, a range a-b stepping by 1. */
export function parseTeeth(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d+)-(\d+)$/.exec(part);
    if (m) { const a = Number(m[1]), b = Number(m[2]); for (let k = Math.min(a, b); k <= Math.max(a, b) && out.length < 40; k++) out.push(k); continue; }
    const n = Number(part);
    if (Number.isFinite(n)) out.push(Math.round(n));
  }
  return out.slice(0, 40);
}

// ---- the sprocket ----

export interface SprocketGeom {
  /** pitch radius of the sprocket: the roller centres lie on it */
  R: number;
  /** the roller seat's radius (ISO 606: 0.505 d1 + 0.069 cbrt(d1)) */
  ri: number;
  /** the seat's half angle (rad): (120 deg - 90 deg / z) / 2 */
  beta: number;
  /** tip radius */
  ra: number;
  /** root radius (pitch radius less the roller seat's depth below the centre) */
  rf: number;
  /** half the width of a gap at the tip circle (mm) */
  wTip: number;
  /** the flat width left on the tooth tip (mm, on the tip circle); the tooth is pointed when this is small */
  land: number;
}

/** The numbers of a sprocket of z teeth for a chain of this pitch and roller. */
export function sprocketGeom(z: number, pitch: number, roller: number): SprocketGeom {
  const R = pitch / (2 * Math.sin(Math.PI / z));
  const ri = 0.505 * roller + 0.069 * Math.cbrt(roller);
  const beta = rad(60 - 45 / z);
  const ra = R + 0.575 * pitch - roller / 2;
  const tau = (2 * Math.PI) / z;
  let wTip = ri * 1.5;
  // the tooth keeps a land at the tip: narrow the gap where it would be pointed
  const minLand = 0.4;
  let land = tau * ra - 2 * wTip;
  if (land < minLand) { wTip = Math.max(ri * 1.05, (tau * ra - minLand) / 2); land = tau * ra - 2 * wTip; }
  return { R, ri, beta, ra, rf: R - ri, wTip, land };
}

export interface Pt { id: string; x: number; y: number }
export type Ent = Record<string, unknown> & { type: string; id: string };
export interface Outline { points: Pt[]; entities: Ent[]; warnings: string[] }

/** A small sketch builder: points and entities with fresh ids. */
class Draw {
  points: Pt[] = [];
  entities: Ent[] = [];
  /** exact: coordinates are kept as they are (a path must meet itself within 1e-6 mm; a profile only needs to look right) */
  constructor(private readonly exact = false) {}
  xy(x: number, y: number): string { const id = 'p' + (this.points.length + 1); this.points.push({ id, x: this.exact ? x : r3(x), y: this.exact ? y : r3(y) }); return id; }
  ent(type: string, rest: Record<string, unknown>): void { this.entities.push({ type, id: 'e' + (this.entities.length + 1), ...rest }); }
  circle(cx: number, cy: number, r: number): void { this.ent('circle', { c: this.xy(cx, cy), r: r3(r) }); }
}

/** The closed outline of a sprocket centred on `c` (the tip arcs and, in every gap, the roller seat arc with a straight flank to each side), the bore and the bolt holes as inner circles. */
export function sprocketOutline(z: number, pitch: number, roller: number, c: [number, number]): Outline {
  const warnings: string[] = [];
  const g = sprocketGeom(z, pitch, roller);
  if (g.land < 0.5) warnings.push('pointed');
  const d = new Draw(true);   // exact: an arc's two ends must lie on its circle for the outline to close
  const tau = (2 * Math.PI) / z;
  const c0 = d.xy(c[0], c[1]);
  const at = (rho: number, a: number): [number, number] => [c[0] + rho * Math.cos(a), c[1] + rho * Math.sin(a)];
  const delta = Math.asin(Math.min(0.999, g.wTip / g.ra));
  // per gap k: the tip point each side (T-, T+), and the ends of the seat arc (E-, E+); the seat is centred on the roller centre
  const gap: Array<{ tm: string; tp: string }> = [];
  for (let k = 0; k < z; k++) {
    const th = k * tau;
    const cen = d.xy(...at(g.R, th));
    const cp = at(g.R, th);
    const ePlus = d.xy(cp[0] + g.ri * Math.cos(th + Math.PI - g.beta), cp[1] + g.ri * Math.sin(th + Math.PI - g.beta));
    const eMinus = d.xy(cp[0] + g.ri * Math.cos(th + Math.PI + g.beta), cp[1] + g.ri * Math.sin(th + Math.PI + g.beta));
    const tp = d.xy(...at(g.ra, th + delta));
    const tm = d.xy(...at(g.ra, th - delta));
    d.ent('arc', { c: cen, p1: ePlus, p2: eMinus });   // counter-clockwise from the upper end of the seat round to the lower one
    d.ent('line', { p1: eMinus, p2: tm });
    d.ent('line', { p1: ePlus, p2: tp });
    gap.push({ tm, tp });
  }
  for (let k = 0; k < z; k++) d.ent('arc', { c: c0, p1: gap[k].tp, p2: gap[(k + 1) % z].tm });   // the tip of the tooth between gap k and gap k+1
  return { points: d.points, entities: d.entities, warnings };
}

/** The bore and the bolt holes of a sprocket as circles of one sketch (cut through the sprocket). */
export function sprocketHoles(c: [number, number], opts: { bore: number; bcd?: number; bolts?: number; boltDia?: number }): Outline {
  const d = new Draw();
  if (opts.bore > 0) d.circle(c[0], c[1], opts.bore / 2);
  if (opts.bcd && opts.bolts && opts.boltDia) {
    for (let i = 0; i < opts.bolts; i++) { const a = (2 * Math.PI * i) / opts.bolts + Math.PI / 2; d.circle(c[0] + (opts.bcd / 2) * Math.cos(a), c[1] + (opts.bcd / 2) * Math.sin(a), opts.boltDia / 2); }
  }
  return { points: d.points, entities: d.entities, warnings: [] };
}

// ---- the chain path ----

export interface ChainFit {
  /** pitch radii of the chainring and of the sprocket the chain runs on */
  r1: number; r2: number;
  /** the whole number of links (always even) and the chain length */
  links: number; length: number;
  /** the centre distance that makes the path exactly `links` pitches long (the typed one is rounded to fit) */
  centre: number;
  /** the angle of the straight runs to the axle line (rad) */
  gamma: number;
}

/** The closed length of a chain round two circles of radii r1 >= r2, centres c apart. */
export function loopLength(r1: number, r2: number, c: number): number {
  const gamma = Math.asin(Math.max(-1, Math.min(1, (r1 - r2) / c)));
  return 2 * c * Math.cos(gamma) + r1 * (Math.PI + 2 * gamma) + r2 * (Math.PI - 2 * gamma);
}

/** The link count (rounded up to an even number) and the centre distance that fits it exactly. Null when the sprockets collide or the distance is too small. */
export function chainFit(r1In: number, r2In: number, centre: number, pitch: number): ChainFit | null {
  const r1 = Math.max(r1In, r2In), r2 = Math.min(r1In, r2In);
  if (!(centre > r1 + r2 + 1e-6) || !(pitch > 0)) return null;
  const links = 2 * Math.ceil(loopLength(r1, r2, centre) / pitch / 2);
  const target = links * pitch;
  // loopLength grows with the centre distance: bisect for the one that gives exactly `links` pitches
  let lo = centre, hi = centre + 2 * pitch + 1;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (loopLength(r1, r2, mid) < target) lo = mid; else hi = mid; }
  const c = (lo + hi) / 2;
  return { r1: r1In, r2: r2In, links, length: target, centre: c, gamma: Math.asin((r1 - r2) / c) };
}

/**
 * The open path of the chain on the pitch circles: it starts at the left of the chainring where the run is vertical, goes round the underside, the rear
 * sprocket and the top, and stops 0.3 mm short of the start (a closed loop has no start for the pattern). Sketch coordinates, the chainring at the origin.
 */
export function chainPath(r1: number, r2: number, centre: number, length: number): Outline {
  const d = new Draw(true);
  // the chainring is the larger of the two in the sketch; a larger rear sprocket swaps the circles' sides, but the maths is the same
  const gamma = Math.asin((r1 - r2) / centre);
  const O1 = d.xy(0, 0), O2 = d.xy(centre, 0);
  const s = Math.sin(gamma), cg = Math.cos(gamma);
  const start = d.xy(-r1, 0);
  const lo1 = d.xy(r1 * s, -r1 * cg), lo2 = d.xy(centre + r2 * s, -r2 * cg);
  const up2 = d.xy(centre + r2 * s, r2 * cg), up1 = d.xy(r1 * s, r1 * cg);
  // stops short of the start by 0.3 mm so the copies fit inside the path
  const back = 0.3 / r1;
  const end = d.xy(-r1 * Math.cos(back), r1 * Math.sin(back));
  d.ent('arc', { c: O1, p1: start, p2: lo1 });
  d.ent('line', { p1: lo1, p2: lo2 });
  d.ent('arc', { c: O2, p1: lo2, p2: up2 });
  d.ent('line', { p1: up2, p2: up1 });
  d.ent('arc', { c: O1, p1: up1, p2: end });
  void length;
  return { points: d.points, entities: d.entities, warnings: [] };
}

// ---- checks and the readout ----

export type BikeIssueCode = 'nothing' | 'pitch' | 'teeth' | 'size' | 'bolts' | 'width' | 'collide' | 'centre' | 'sprocket';
export interface BikeIssue { code: BikeIssueCode; params: Record<string, string | number>; message: string }

const pos = (v: number): boolean => Number.isFinite(v) && v > 0;

/** Which sprockets exist (the chainring first, then the cassette's), with their tooth counts. */
export function sprocketList(p: BikeParams): Array<{ kind: 'ring' | 'cog'; teeth: number }> {
  return [...(p.ring.on ? [{ kind: 'ring' as const, teeth: p.ring.teeth }] : []), ...(p.cassette.on ? p.cassette.teeth.map((teeth) => ({ kind: 'cog' as const, teeth })) : [])];
}

/** The first problem with the parameters (none when the ops can be made). */
export function bikeIssue(p: BikeParams): BikeIssue | null {
  const bad = (code: BikeIssueCode, message: string, params: Record<string, string | number> = {}): BikeIssue => ({ code, params, message });
  if (!p.ring.on && !p.cassette.on) return bad('nothing', 'Turn on the chainring or the cassette');
  if (![p.pitch, p.roller, p.innerWidth].every(pos)) return bad('pitch', 'Pitch, roller diameter and inner width must be more than 0');
  if (p.roller >= p.pitch) return bad('pitch', 'The roller must be smaller than the pitch');
  const all = [...(p.ring.on ? [p.ring.teeth] : []), ...(p.cassette.on ? p.cassette.teeth : [])];
  for (const z of all) if (!Number.isInteger(z) || z < 6 || z > 120) return bad('teeth', 'Tooth counts are whole numbers from 6 to 120', { z });
  if (p.cassette.on && !p.cassette.teeth.length) return bad('teeth', 'The cassette needs at least one tooth count', { z: 0 });
  if (p.ring.on) {
    const g = sprocketGeom(p.ring.teeth, p.pitch, p.roller);
    if (!pos(p.ring.thickness)) return bad('size', 'The thickness must be more than 0');
    if (!(p.ring.bore >= 0) || p.ring.bore / 2 >= g.rf - 1) return bad('size', 'The bore must be smaller than the root circle', { max: r3(2 * (g.rf - 1)) });
    if (p.ring.bolts > 0) {
      if (!Number.isInteger(p.ring.bolts) || p.ring.bolts < 2) return bad('bolts', 'The bolt count is a whole number, at least 2');
      if (!pos(p.ring.bcd) || !pos(p.ring.boltDia)) return bad('bolts', 'The bolt circle and the bolt hole must be more than 0');
      const lo = p.ring.bore / 2 + p.ring.boltDia / 2 + 0.5, hi = g.rf - p.ring.boltDia / 2 - 0.5;
      if (p.ring.bcd / 2 < lo || p.ring.bcd / 2 > hi) return bad('bolts', 'The bolt holes must lie between the bore and the root circle', { min: r3(2 * lo), max: r3(2 * hi) });
    }
  }
  if (p.cassette.on) {
    if (!pos(p.cassette.thickness) || !pos(p.cassette.spacing)) return bad('size', 'The thickness and the spacing must be more than 0');
    if (p.cassette.thickness >= p.cassette.spacing) return bad('size', 'The sprocket thickness must be less than the spacing');
    for (const z of p.cassette.teeth) if (p.cassette.bore / 2 >= sprocketGeom(z, p.pitch, p.roller).rf - 1) return bad('size', 'The bore must be smaller than the root circle of the smallest sprocket', { max: r3(2 * (sprocketGeom(Math.min(...p.cassette.teeth), p.pitch, p.roller).rf - 1)) });
  }
  const tooth = Math.max(p.ring.on ? p.ring.thickness : 0, p.cassette.on ? p.cassette.thickness : 0);
  if (tooth > p.innerWidth) return bad('width', 'A sprocket thicker than the width between the inner plates does not fit the chain', { max: p.innerWidth });
  if (p.ring.on && p.cassette.on && p.chain.mode !== 'off') {
    if (!(p.chain.sprocket >= 0 && p.chain.sprocket < p.cassette.teeth.length)) return bad('sprocket', 'Pick a sprocket of the cassette');
    const r1 = sprocketGeom(p.ring.teeth, p.pitch, p.roller).ra, r2 = sprocketGeom(p.cassette.teeth[p.chain.sprocket], p.pitch, p.roller).ra;
    if (!(p.centre > r1 + r2)) return bad('collide', 'The sprockets overlap at this centre distance (tip circles)', { min: r3(r1 + r2) });
  } else if (p.ring.on && p.cassette.on) {
    const r1 = sprocketGeom(p.ring.teeth, p.pitch, p.roller).ra, r2 = sprocketGeom(Math.max(...p.cassette.teeth), p.pitch, p.roller).ra;
    if (!(p.centre > r1 + r2)) return bad('collide', 'The sprockets overlap at this centre distance (tip circles)', { min: r3(r1 + r2) });
  }
  if (p.chain.mode !== 'off' && !(p.ring.on && p.cassette.on)) return bad('centre', 'The chain needs the chainring and the cassette');
  return null;
}

export interface BikeReadout {
  ring: { pitchDia: number; tipDia: number; rootDia: number } | null;
  cassette: Array<{ teeth: number; pitchDia: number; tipDia: number; z: number }>;
  /** the gear ratio of the chosen sprocket against the chainring */
  ratio: number | null;
  chain: ChainFit | null;
  /** chain warnings: 'tooMany' beyond LINKS_WARN in Links mode */
  warnings: string[];
}

export function bikeReadout(p: BikeParams): BikeReadout {
  const ring = p.ring.on ? sprocketGeom(p.ring.teeth, p.pitch, p.roller) : null;
  const cass = p.cassette.on ? p.cassette.teeth.map((teeth, i) => { const g = sprocketGeom(teeth, p.pitch, p.roller); return { teeth, pitchDia: r3(2 * g.R), tipDia: r3(2 * g.ra), z: r3(i * p.cassette.spacing) }; }) : [];
  const warnings: string[] = [];
  let chain: ChainFit | null = null, ratio: number | null = null;
  if (p.chain.mode !== 'off' && ring && p.cassette.on && p.chain.sprocket >= 0 && p.chain.sprocket < p.cassette.teeth.length) {
    const rear = sprocketGeom(p.cassette.teeth[p.chain.sprocket], p.pitch, p.roller);
    chain = chainFit(ring.R, rear.R, p.centre, p.pitch);
    ratio = r3(p.ring.teeth / p.cassette.teeth[p.chain.sprocket]);
    if (chain && p.chain.mode === 'links' && chain.links > LINKS_WARN) warnings.push('tooMany');
  }
  return { ring: ring ? { pitchDia: r3(2 * ring.R), tipDia: r3(2 * ring.ra), rootDia: r3(2 * ring.rf) } : null, cassette: cass, ratio, chain, warnings };
}

// ---- the features ----

type Feat = Record<string, unknown> & { type: string; id: string };

/** The width of the chain over the pins (the outer plates' faces). */
export function chainWidths(p: BikeParams): { plate: number; gap: number; outerHalf: number } {
  const plate = 0.85, gap = 0.1;
  return { plate, gap, outerHalf: p.innerWidth / 2 + plate + gap + plate };
}

/** All the features of the wizard for these parameters, numbered from `n` (the document's next feature id). */
export function bikeFeatures(p: BikeParams, n: number): Feat[] {
  const out: Feat[] = [];
  let seq = n;
  const id = (): string => `F${seq++}`;
  const plane = (name: string, z: number): string => { const pid = id(); out.push({ type: 'plane', id: pid, name, mode: 'offset', base: { kind: 'std', id: 'top' }, offset: r3(z) }); return pid; };
  const names = new Set<string>();
  const unique = (base: string): string => { let k = base, i = 2; while (names.has(k)) k = `${base} ${i++}`; names.add(k); return k; };
  const sprocket = (label: string, z: number, c: [number, number], zStart: number, thickness: number, bore: number, bolts?: { bcd: number; bolts: number; boltDia: number }): void => {
    const o = sprocketOutline(z, p.pitch, p.roller, c);
    const pl = plane(`${label} plane`, zStart);
    const sk = id();
    out.push({ type: 'sketch', id: sk, name: `${label} profile`, plane: { kind: 'feature', id: pl }, points: o.points, entities: o.entities, constraints: [] });
    out.push({ type: 'extrude', id: id(), name: label, op: 'newBody', body: unique(label), sketch: sk, end: 'blind', depth: r3(thickness) });
    const h = sprocketHoles(c, { bore, ...(bolts ? { bcd: bolts.bcd, bolts: bolts.bolts, boltDia: bolts.boltDia } : {}) });
    if (!h.entities.length) return;
    const hs = id();
    out.push({ type: 'sketch', id: hs, name: `${label} bore`, plane: { kind: 'feature', id: pl }, points: h.points, entities: h.entities, constraints: [] });
    out.push({ type: 'extrude', id: id(), name: `${label} bore`, op: 'cut', sketch: hs, end: 'blind', depth: r3(thickness), flip: true });
  };
  // where the chain runs: the middle plane of the chosen sprocket (z of its middle) and the chainring is moved by the line offset
  const cogZ = (i: number): number => i * p.cassette.spacing;
  const chainZ = p.cassette.on && p.chain.sprocket >= 0 && p.chain.sprocket < p.cassette.teeth.length ? cogZ(p.chain.sprocket) + p.cassette.thickness / 2 : 0;
  if (p.ring.on) {
    const zr = p.cassette.on && p.chain.mode !== 'off' ? chainZ - p.ring.thickness / 2 + p.chain.lineOffset : 0;
    sprocket(`Chainring ${p.ring.teeth}T`, p.ring.teeth, [0, 0], zr, p.ring.thickness, p.ring.bore, p.ring.bolts > 0 ? { bcd: p.ring.bcd, bolts: p.ring.bolts, boltDia: p.ring.boltDia } : undefined);
  }
  if (p.cassette.on) {
    p.cassette.teeth.forEach((z, i) => sprocket(`Sprocket ${z}T`, z, [p.centre, 0], cogZ(i), p.cassette.thickness, p.cassette.bore));
  }
  if (p.chain.mode !== 'off' && p.ring.on && p.cassette.on) out.push(...chainFeatures(p, chainZ, id, plane));
  return out;
}

function chainFeatures(p: BikeParams, zMid: number, id: () => string, plane: (name: string, z: number) => string): Feat[] {
  const out: Feat[] = [];
  const ring = sprocketGeom(p.ring.teeth, p.pitch, p.roller), rear = sprocketGeom(p.cassette.teeth[p.chain.sprocket], p.pitch, p.roller);
  const fit = chainFit(ring.R, rear.R, p.centre, p.pitch);
  if (!fit) return out;
  // the circle of the larger sprocket sits at the origin of the path sketch; the path is then placed so the chainring stays at the origin (the larger is the chainring in practice)
  const big = ring.R >= rear.R;
  void big;
  const w = chainWidths(p);
  const r1 = Math.max(ring.R, rear.R), r2 = Math.min(ring.R, rear.R);
  const path = chainPath(r1, r2, fit.centre, fit.length);
  const zPath = plane('Chain plane', zMid);
  const pathId = id();
  out.push({ type: 'sketch', id: pathId, name: 'Chain path', plane: { kind: 'feature', id: zPath }, points: path.points, entities: path.entities, constraints: [] });
  const seeds: string[] = [];
  const pitch = p.pitch;
  // the link pair at the path start (-r1, 0) pointing down (-Y): the pins of the outer link at s = 0 and one pitch, the inner link's at one and two pitches
  const sx = -r1;
  const pin = (s: number): [number, number] => [sx, -s];
  const stadium = (name: string, s0: number, s1: number, rr: number, holeR: number): { points: Pt[]; entities: Ent[] } => {
    const d = new Draw();
    const a = pin(s0), b = pin(s1);
    const pa = d.xy(a[0], a[1]), pb = d.xy(b[0], b[1]);
    const l1 = d.xy(a[0] - rr, a[1]), l2 = d.xy(b[0] - rr, b[1]), r1p = d.xy(a[0] + rr, a[1]), r2p = d.xy(b[0] + rr, b[1]);
    d.ent('line', { p1: l1, p2: l2 });
    d.ent('line', { p1: r1p, p2: r2p });
    d.ent('arc', { c: pa, p1: r1p, p2: l1 });   // the end round the first pin (counter-clockwise, over the top)
    d.ent('arc', { c: pb, p1: l2, p2: r2p });   // the end round the second pin (over the bottom)
    d.circle(a[0], a[1], holeR); d.circle(b[0], b[1], holeR);
    void name;
    return { points: d.points, entities: d.entities };
  };
  const body = (name: string, zStart: number, depth: number, sk: { points: Pt[]; entities: Ent[] }): void => {
    const pl = plane(`${name} plane`, zMid + zStart);
    const sid = id();
    out.push({ type: 'sketch', id: sid, name: `${name} profile`, plane: { kind: 'feature', id: pl }, points: sk.points, entities: sk.entities, constraints: [] });
    const eid = id();
    out.push({ type: 'extrude', id: eid, name, op: 'newBody', body: name, sketch: sid, end: 'blind', depth: r3(depth) });
    seeds.push(eid);
  };
  const plateR = 4.2, holeR = 1.8, iw = p.innerWidth / 2;
  const disc = (s: number, r: number, inner: number): { points: Pt[]; entities: Ent[] } => { const d = new Draw(); const a = pin(s); d.circle(a[0], a[1], r); if (inner > 0) d.circle(a[0], a[1], inner); return { points: d.points, entities: d.entities }; };
  const tOut = w.plate;
  body('Chain outer plate L', -(iw + w.plate + w.gap + tOut), tOut, stadium('o', 0, pitch, plateR, holeR));
  body('Chain inner plate L', -(iw + w.plate), w.plate, stadium('i', pitch, 2 * pitch, plateR - 0.4, holeR));
  body('Chain inner plate R', iw, w.plate, stadium('i', pitch, 2 * pitch, plateR - 0.4, holeR));
  body('Chain outer plate R', iw + w.plate + w.gap, tOut, stadium('o', 0, pitch, plateR, holeR));
  if (p.chain.mode === 'links') {
    body('Chain roller A', -iw, p.innerWidth, disc(0, p.roller / 2, holeR));
    body('Chain roller B', -iw, p.innerWidth, disc(pitch, p.roller / 2, holeR));
    body('Chain pin A', -w.outerHalf, 2 * w.outerHalf, disc(0, holeR - 0.05, 0));
    body('Chain pin B', -w.outerHalf, 2 * w.outerHalf, disc(pitch, holeR - 0.05, 0));
  }
  out.push({ type: 'curvepattern', id: id(), name: `Chain ${fit.links} links`, seeds, path: pathId, count: fit.links / 2, distanceType: 'spacing', spacing: r3(2 * pitch), orientation: 'tangent' });
  return out;
}

/** The ops that append the wizard's features to the document (in one tree folder named after the wizard, see wizardGroup.ts), numbered from the next feature id. */
export function bikeOps(doc: { features: Array<{ id?: string }>; seq?: number }, p: BikeParams): EditOp[] {
  let n = doc.seq ?? 1;
  for (const f of doc.features) { const m = /^F(\d+)$/.exec(String(f.id ?? '')); if (m) n = Math.max(n, Number(m[1]) + 1); }
  const ops = bikeFeatures(p, n).map((feature) => ({ op: 'add', feature }) as unknown as EditOp);
  return groupOps(ops, wizardGroupName(doc.features, t('bike.title')));
}
