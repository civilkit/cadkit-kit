// What the Bicycle frame wizard draws in the 3D view while a field has focus: the lengths and angles that field sets (or belongs to), as blue leaders and arcs
// on the previewed frame. Pure: the wizard asks for the marks of a field name, the viewport draws them (Viewport.setGuides). Side view: x forward, z up, y = 0.
import type { MeasureMark } from '@kit/viewport';
import { bikeSkeleton, effectiveReach, frontAxle, rearAxleX, type BikeFrameParams } from './bikeFrame';

type V = [number, number, number];
const fmt = (v: number): string => String(Math.round(v * 10) / 10);
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A length leader from a to b, shifted `off` mm to the outside of the member so it does not sit on the tube; `text` defaults to the length. */
function leader(a: V, b: V, text?: string, off = 28): MeasureMark {
  const d = unit(sub(b, a));
  let n: V = [-d[2], 0, d[0]];
  if (n[2] + 1e-3 * n[0] < 0) n = mul(n, -1);
  const s = mul(n, off);
  return { a: add(a, s), b: add(b, s), text: text ?? `${fmt(len(sub(b, a)))} mm` };
}

/** The angle at `c` between the directions d1 and d2 (side view), as an arc of radius r labelled with its size. */
function arc(c: V, d1: V, d2: V, r: number): MeasureMark {
  const a1 = Math.atan2(d1[2], d1[0]);
  let da = Math.atan2(d2[2], d2[0]) - a1;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const path: number[][] = [];
  for (let i = 0; i <= 16; i++) { const a = a1 + (da * i) / 16; path.push([c[0] + r * Math.cos(a), 0, c[2] + r * Math.sin(a)]); }
  return { a: c, b: c, text: `${fmt((Math.abs(da) * 180) / Math.PI)}°`, path };
}

const MEMBERS = ['head', 'top', 'down', 'seat', 'shell', 'chainStay', 'seatStay'] as const;
export type GuideMember = (typeof MEMBERS)[number];

/** The marks for a wizard field name (`seatAngle`, `stack`, `seatStayD`...), or none for a field that has no picture. */
export function bikeFrameGuides(p0: BikeFrameParams, field: string): MeasureMark[] {
  const p = { ...p0, reach: effectiveReach(p0) };
  const sk = bikeSkeleton(p);
  const P = (id: string): V => { const q = sk.points.find((x) => x.id === id); if (!q) throw new Error('no point ' + id); return [q.x, q.y, q.z]; };
  const flat = (v: V): V => [v[0], 0, v[2]];
  const bb = P('bb'), top = P('topSeat'), seatTop = P('seatTop'), headBot = P('headBot'), headTop = P('headTop'), topHead = P('topHead'), downHead = P('downHead');
  const axle = flat(P('axleL')), us = unit(sub(seatTop, bb)), dh = unit(sub(headBot, headTop));
  const front = frontAxle(p, headBot), crown = add(headBot, mul(dh, p.forkLength));
  const seatAngle = (): MeasureMark => arc(bb, [-1, 0, 0], us, Math.min(160, p.seatTube * 0.3));
  const headAngle = (): MeasureMark => arc(headBot, [-1, 0, 0], unit(sub(headTop, headBot)), Math.min(100, p.headTube * 0.8));
  const stack = (): MeasureMark => leader([p.reach, 0, 0], [p.reach, 0, p.stack], `${fmt(p.stack)} mm`, 40);
  const reach = (): MeasureMark => leader([0, 0, p.stack], [p.reach, 0, p.stack], `${fmt(p.reach)} mm`, 40);
  const chain = (): MeasureMark => leader(bb, axle, `${fmt(p.chainStay)} mm`);
  const fork = (): MeasureMark[] => [leader(headBot, crown, `${fmt(p.forkLength)} mm`), { a: crown, b: front, text: `${fmt(p.forkOffset)} mm` }];
  switch (field) {
    case 'seatAngle': return [seatAngle(), leader(bb, top)];
    case 'seatTube': return [leader(bb, top), seatAngle()];
    case 'headAngle': return [headAngle(), leader(headBot, headTop)];
    case 'headTube': return [leader(headBot, headTop), headAngle()];
    case 'stack': case 'reach': return [stack(), reach()];
    case 'wheelbase': return [leader(axle, flat(front), `${fmt(front[0] - axle[0])} mm`, 60)];
    case 'chainStay': return [chain(), leader([axle[0], 0, 0], axle, `${fmt(p.bbDrop)} mm`, 20)];
    case 'bbDrop': return [leader([axle[0], 0, 0], axle, `${fmt(p.bbDrop)} mm`, 20), chain()];
    case 'dropoutSpacing': return [{ a: P('axleL'), b: P('axleR'), text: `${fmt(p.dropoutSpacing)} mm` }];
    case 'shellWidth': return [{ a: P('shellL'), b: P('shellR'), text: `${fmt(p.shellWidth)} mm` }];
    case 'forkLength': case 'forkOffset': return fork();
    case 'seatStayDrop': return [leader(flat(P('ssTubeL')), top, `${fmt(p.seatStayDrop)} mm`, 20), seatAngle()];
    default: break;
  }
  // a tube's diameter or wall: that member's length, its angle to the horizontal and its angles at the joints it makes (side view)
  const m = /^(head|top|down|seat|shell|chainStay|seatStay)[DT]$/.exec(field);
  if (!m) return [];
  const member = m[1] as GuideMember;
  const horiz = (a: V, b: V): MeasureMark => { const lo = a[2] <= b[2] ? a : b, hi = lo === a ? b : a; const d = unit(sub(hi, lo)); return arc(lo, [d[0] < 0 ? -1 : 1, 0, 0], d, 90); };
  const jointArc = (c: V, toward: V, other: V): MeasureMark => arc(c, unit(sub(toward, c)), unit(sub(other, c)), 70);
  switch (member) {
    case 'head': return [leader(headBot, headTop), headAngle()];
    case 'seat': return [leader(bb, seatTop), seatAngle()];
    case 'top': return [leader(top, topHead), jointArc(top, topHead, seatTop), jointArc(topHead, top, headBot)];
    case 'down': return [leader(bb, downHead), horiz(bb, downHead), jointArc(bb, downHead, seatTop)];
    case 'shell': return [{ a: P('shellL'), b: P('shellR'), text: `${fmt(p.shellWidth)} mm` }];
    case 'chainStay': return [chain(), horiz(bb, axle), jointArc(bb, axle, seatTop)];
    case 'seatStay': {
      const foot = P('ssFootL'), joint = P('ssTubeL');
      return [leader(foot, joint, `${fmt(len(sub(joint, foot)))} mm`, 20), horiz(flat(foot), flat(joint)), jointArc(flat(joint), flat(foot), bb)];
    }
  }
}
