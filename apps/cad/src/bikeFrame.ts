// The Bicycle frame wizard's rules: the geometry inputs a frame builder thinks in (seat and head angle, seat tube, head tube, reach and stack, bottom bracket drop,
// chain stay length, dropout spacing, fork), the skeleton they place (one 3D sketch of lines, so it stays editable), the tubes, and the `frame` feature that
// follows it. Nothing here touches the DOM or the kernel.
// Layout: side view in the XZ plane (x forward, z up), the bottom bracket centre at the origin, y across the bike. Members, in the order the kernel numbers them
// (the lowest one runs through at a joint): bottom bracket shell, two dropouts, seat tube, down tube, head tube, top tube, two chain stays, two seat stays.
import type { EditOp } from '@ck/session';
import { t } from './i18n';
import { groupOps, wizardGroupName } from './wizardGroup';
import { extendLibrary, frameFeature, DEFAULT_FRAME, type FrameParams, type JointChoice, type MemberChoice, type ProfileDef } from './frame/frameLib';

export interface BikeFrameParams {
  /** seat tube angle from horizontal, deg */
  seatAngle: number;
  /** head tube angle from horizontal, deg */
  headAngle: number;
  /** bottom bracket centre to the top tube centre along the seat tube, mm */
  seatTube: number;
  /** how far the seat tube runs on above the top tube, mm */
  seatTubeExtra: number;
  headTube: number;
  /** which of reach / wheelbase is the input; the other is worked out */
  drive: 'reach' | 'wheelbase';
  /** bottom bracket centre to the top of the head tube, forward, mm */
  reach: number;
  /** bottom bracket centre to the top of the head tube, up, mm */
  stack: number;
  wheelbase: number;
  /** how far the bottom bracket is below the axle line, mm */
  bbDrop: number;
  /** bottom bracket centre to the rear axle, along the side view, mm */
  chainStay: number;
  /** width between the dropouts, mm */
  dropoutSpacing: number;
  /** width of the bottom bracket shell, mm */
  shellWidth: number;
  /** fork axle to crown and offset: they place the front axle (the wheelbase) */
  forkLength: number;
  forkOffset: number;
  /** front wheel rolling radius with the tyre, mm: only trail and wheel flop use it */
  wheelRadius: number;
  /** where the seat stays join the seat tube, mm below the top tube centre */
  seatStayDrop: number;
  tubes: { shell: [number, number]; head: [number, number]; top: [number, number]; down: [number, number]; seat: [number, number]; chainStay: [number, number]; seatStay: [number, number] };
}

export const DEFAULT_BIKE_FRAME: BikeFrameParams = {
  seatAngle: 73, headAngle: 72, seatTube: 540, seatTubeExtra: 30, headTube: 130,
  drive: 'reach', reach: 385, stack: 532, wheelbase: 1000, bbDrop: 70, chainStay: 420, dropoutSpacing: 135, shellWidth: 68,
  forkLength: 370, forkOffset: 45, wheelRadius: 336, seatStayDrop: 25,
  tubes: { shell: [40, 2.5], head: [44, 2], top: [31.8, 1.5], down: [35, 1.5], seat: [31.8, 1.5], chainStay: [22, 1.5], seatStay: [16, 1.2] },
};

const rad = (d: number): number => (d * Math.PI) / 180;
const r3 = (v: number): number => Math.round(v * 1e5) / 1e5 + 0;
type P = [number, number, number];

/** How far above the rear axle the seat stays meet the dropout plate, mm (the plate runs 22 mm below the axle and 40 above; the chain stay's radius plus the seat stay's must fit between the two). */
const DROP_SEAT_STAY = 25;
/** How far the top tube and the down tube join below the top and above the bottom of the head tube, mm along its axis: the head tube runs on past them (a real head tube is 15 to 20 mm longer than the tubes' own spread each end), and on a short one the joins stay clear of each other. */
export const headJoinOffset = (p: { headTube: number }): number => Math.min(35, 0.27 * p.headTube);

/** The front axle position for the head tube bottom `htb` along the steering axis `dh`: the fork's axle-to-crown length down the axis and its offset ahead of it. */
export function frontAxle(p: BikeFrameParams, htb: P): P {
  const ha = rad(p.headAngle);
  const dh: P = [Math.cos(ha), 0, -Math.sin(ha)], n: P = [Math.sin(ha), 0, Math.cos(ha)];
  return [htb[0] + dh[0] * p.forkLength + n[0] * p.forkOffset, 0, htb[2] + dh[2] * p.forkLength + n[2] * p.forkOffset];
}

/** The rear axle (side view): the chain stay length out from the bottom bracket, the axle `bbDrop` above its height. */
export const rearAxleX = (p: BikeFrameParams): number => -Math.sqrt(Math.max(0, p.chainStay ** 2 - p.bbDrop ** 2));

/** Reach that gives a wheelbase (the front axle moves one for one with the head tube). */
export function reachForWheelbase(p: BikeFrameParams, wheelbase: number): number {
  const at0 = frontAxle(p, headBottom({ ...p, reach: 0 })!)[0] - rearAxleX(p);
  return wheelbase - at0;
}
const headBottom = (p: BikeFrameParams): P | null => {
  const ha = rad(p.headAngle);
  return [p.reach + Math.cos(ha) * p.headTube, 0, p.stack - Math.sin(ha) * p.headTube];
};

/** The reach in use: the typed one, or the one a typed wheelbase asks for. */
export const effectiveReach = (p: BikeFrameParams): number => (p.drive === 'wheelbase' ? reachForWheelbase(p, p.wheelbase) : p.reach);

export interface Skeleton { points: Array<{ id: string; x: number; y: number; z: number }>; lines: Array<{ id: string; a: string; b: string; role: Role }> }
export type Role = 'shell' | 'drop' | 'seat' | 'down' | 'head' | 'top' | 'chainStay' | 'seatStay';

/** The skeleton: points and the line of every member. Entity ids are the names the cut list shows. */
export function bikeSkeleton(p0: BikeFrameParams): Skeleton {
  const p = { ...p0, reach: effectiveReach(p0) };
  const sa = rad(p.seatAngle), ha = rad(p.headAngle);
  const us: P = [-Math.cos(sa), 0, Math.sin(sa)];
  const dh: P = [Math.cos(ha), 0, -Math.sin(ha)];
  const at = (o: P, d: P, s: number): P => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];
  const bb: P = [0, 0, 0];
  const jTop = at(bb, us, p.seatTube);   // the top tube joins here
  const seatEnd = at(bb, us, p.seatTube + p.seatTubeExtra);
  const htTop: P = [p.reach, 0, p.stack];
  const htBot = headBottom(p)!;
  const ext = headJoinOffset(p), topJoin = at(htTop, dh, ext), downJoin = at(htBot, dh, -ext);
  const ax = rearAxleX(p), hs = p.dropoutSpacing / 2, sw = p.shellWidth / 2;
  const pts = new Map<string, P>();
  const put = (id: string, v: P): string => { pts.set(id, [r3(v[0]), r3(v[1]), r3(v[2])]); return id; };
  const lines: Skeleton['lines'] = [];
  const line = (id: string, a: string, b: string, role: Role): void => { lines.push({ id, a, b, role }); };
  const pBB = put('bb', bb);
  line('shell', put('shellL', [0, sw, 0]), put('shellR', [0, -sw, 0]), 'shell');
  for (const [s, y] of [['L', hs], ['R', -hs]] as const) {
    put('axle' + s, [ax, y, p.bbDrop]);
    line('drop' + s, put('dropTop' + s, [ax, y, p.bbDrop + 40]), put('dropEnd' + s, [ax, y, p.bbDrop - 22]), 'drop');
    put('ssFoot' + s, [ax, y, p.bbDrop + DROP_SEAT_STAY]);   // the seat stay lands on the upper part of the plate, the chain stay at the axle
  }
  line('seat', pBB, put('seatTop', seatEnd), 'seat');
  line('down', pBB, put('downHead', downJoin), 'down');
  line('head', put('headBot', htBot), put('headTop', htTop), 'head');
  line('top', put('topSeat', jTop), put('topHead', topJoin), 'top');
  for (const s of ['L', 'R']) line('cs' + s, 'shell' + s, 'axle' + s, 'chainStay');
  // both stays arrive at the same height on the seat tube, side by side: one each side of its centre line, inside its section
  // (the kernel cuts an end beside a member as a tee on it), and clear of each other
  const sj = at(bb, us, p.seatTube - p.seatStayDrop), side = Math.max(p.tubes.seatStay[0] / 2 + 0.5, p.tubes.seat[0] / 2 - 4);
  for (const [s, y] of [['L', side], ['R', -side]] as const) line('ss' + s, 'ssFoot' + s, put('ssTube' + s, [sj[0], y, sj[2]]), 'seatStay');
  return { points: [...pts].map(([id, v]) => ({ id, x: v[0], y: v[1], z: v[2] })), lines };
}

/** What the geometry comes to, for the readout. */
export interface BikeFrameReadout { /** the front axle's height above the rear axle: 0 when both wheels stand level, mm */ axleRise: number; wheelbase: number; reach: number; topTube: number; effectiveTopTube: number; chainStay: number; standover: number; staysLength: number; /** ground distance from the contact patch forward to where the steering axis meets the ground (negative: the patch is ahead), mm */ trail: number; /** how far the front drops as the steering turns: trail x sin x cos of the head angle, mm */ wheelFlop: number }
export function bikeFrameReadout(p0: BikeFrameParams): BikeFrameReadout {
  const p = { ...p0, reach: effectiveReach(p0) };
  const sk = bikeSkeleton(p);
  const pt = (id: string): P => { const q = sk.points.find((x) => x.id === id)!; return [q.x, q.y, q.z]; };
  const dist = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const ax = rearAxleX(p);
  const front = frontAxle(p, pt('headBot'));
  const sa = rad(p.seatAngle), ha = rad(p.headAngle);
  const trail = (p.wheelRadius * Math.cos(ha) - p.forkOffset) / Math.sin(ha);
  // effective top tube: horizontal from the seat tube axis (at the top tube's height) to the head tube axis
  const topH = pt('topHead')[2];
  const seatX = -topH / Math.tan(sa);
  return {
    axleRise: Math.round(front[2] - p.bbDrop), wheelbase: Math.round(front[0] - ax), reach: Math.round(p.reach), topTube: Math.round(dist(pt('topSeat'), pt('topHead'))),
    effectiveTopTube: Math.round(pt('topHead')[0] - seatX), chainStay: Math.round(p.chainStay), standover: Math.round(pt('topSeat')[2]),
    staysLength: Math.round(dist(pt('ssFootL'), pt('ssTubeL'))),
    trail: Math.round(trail), wheelFlop: Math.round(trail * Math.sin(ha) * Math.cos(ha)),
  };
}

export type BikeFrameIssue = { code: 'angle' | 'size' | 'fork' | 'wheelbase' | 'stay' | 'tube'; arg?: string } | null;
/** What stops the frame: angles outside 40..90 deg, sizes not above zero, a chain stay shorter than the bottom bracket drop, a wheelbase that asks for a negative reach, a tube wider than its walls. */
export function bikeFrameIssue(p: BikeFrameParams): BikeFrameIssue {
  const ang = (a: number): boolean => Number.isFinite(a) && a >= 40 && a <= 90;
  if (!ang(p.seatAngle)) return { code: 'angle', arg: 'seat' };
  if (!ang(p.headAngle)) return { code: 'angle', arg: 'head' };
  for (const [k, v] of Object.entries({ seatTube: p.seatTube, headTube: p.headTube, stack: p.stack, chainStay: p.chainStay, dropoutSpacing: p.dropoutSpacing, shellWidth: p.shellWidth, forkLength: p.forkLength, bbDrop: p.bbDrop, wheelRadius: p.wheelRadius })) {
    if (!(v > 0)) return { code: 'size', arg: k };
  }
  if (!(p.seatTubeExtra >= 0) || !(p.seatStayDrop >= 0) || !(p.reach > -1e9)) return { code: 'size', arg: 'seatTubeExtra' };
  if (p.chainStay <= p.bbDrop + 50) return { code: 'stay' };
  if (effectiveReach(p) < 50) return { code: 'wheelbase' };
  if (p.seatTube < p.seatStayDrop + 60) return { code: 'stay' };
  for (const [k, [d, w]] of Object.entries(p.tubes)) if (!(d > 0) || !(w > 0) || 2 * w >= d) return { code: 'tube', arg: k };
  return null;
}

const tubeId = (d: number, w: number): string => `bike-tube-${d}x${w}`;
const tubeDef = (d: number, w: number): ProfileDef => ({
  id: tubeId(d, w), label: `Bicycle tube ${d} x ${w}`, family: 'bike', material: 'mild-steel', corner: 'butt',
  section: { kind: 'roundTube', d, t: w }, fittings: [{ id: 'weld', per: 'joint', qty: 1 }],
});
const DROP = { id: 'bike-dropout-20x6', label: 'Bicycle dropout plate 20 x 6', family: 'bike', material: 'mild-steel', corner: 'butt', section: { kind: 'rect', w: 6, h: 20 }, fittings: [{ id: 'weld', per: 'joint', qty: 1 }] } as ProfileDef;

/** The frame's choices for the Frame panel (profiles, members, corners); the tubes are added to the live library so the panel can reopen the frame. */
export function bikeFrameParams(p: BikeFrameParams, sketch: string): FrameParams {
  const defs = [...Object.values(p.tubes).map(([d, w]) => tubeDef(d, w)), DROP];
  extendLibrary({ profiles: defs });
  const by = (r: Role): string => (r === 'shell' ? tubeId(...p.tubes.shell) : r === 'drop' ? DROP.id : r === 'head' ? tubeId(...p.tubes.head) : r === 'top' ? tubeId(...p.tubes.top) : r === 'down' ? tubeId(...p.tubes.down) : r === 'seat' ? tubeId(...p.tubes.seat) : r === 'chainStay' ? tubeId(...p.tubes.chainStay) : tubeId(...p.tubes.seatStay));
  const base = by('top');
  const members: MemberChoice[] = bikeSkeleton(p).lines.filter((l) => by(l.role) !== base).map((l) => ({ segment: l.id, profile: by(l.role) }));
  // every tube meets the next with a butt (the first of two runs through); a cope replaces it when the kernel can cut one
  const joints: JointChoice[] = [];
  return { ...DEFAULT_FRAME, sketch, segments: null, profile: base, corner: 'cope', rotate: 0, hardware: { joint: null, corner3: null, cap: null, foot: null }, joints, teeBoth: false, drill: false, members };
}

/** The two features: the skeleton sketch and the frame on it. */
export function bikeFrameFeatures(p: BikeFrameParams, n: number): Array<Record<string, unknown>> {
  const sk = bikeSkeleton(p);
  const sketchId = 'F' + n;
  const sketch = { type: 'sketch3d', id: sketchId, name: t('bikeframe.sketchName'), points: sk.points, entities: sk.lines.map((l) => ({ type: 'line', id: l.id, p1: l.a, p2: l.b })), constraints: [] };
  const frame = frameFeature('F' + (n + 1), bikeFrameParams(p, sketchId))!;
  return [sketch, frame];
}

export function bikeFrameOps(doc: { features: Array<{ id?: string }>; seq?: number }, p: BikeFrameParams): EditOp[] {
  let n = doc.seq ?? 1;
  for (const f of doc.features) { const m = /^F(\d+)$/.exec(String(f.id ?? '')); if (m) n = Math.max(n, Number(m[1]) + 1); }
  const ops = bikeFrameFeatures(p, n).map((feature) => ({ op: 'add', feature }) as unknown as EditOp);
  return groupOps(ops, wizardGroupName(doc.features, t('bikeframe.title')));
}
