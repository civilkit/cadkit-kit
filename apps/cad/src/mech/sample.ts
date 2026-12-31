// The ready sample: a left front double wishbone as a small assembly, one part per moving body, drawn at the hardpoints.
import type { PartDoc } from '@ck/part-model';
import type { Corner, Setup, V3 } from './suspension';

export const SAMPLE_CORNER: Corner = {
  lowerFront: [150, 300, 190], lowerRear: [-150, 300, 190], lowerBall: [0, 640, 180],
  upperFront: [110, 370, 430], upperRear: [-130, 370, 420], upperBall: [-15, 610, 440],
  tieInner: [110, 290, 262], tieOuter: [105, 630, 260],
  springLower: [0, 520, 184], springUpper: [0, 420, 560],
  wheelCentre: [0, 700, 300], camber: -0.5, toe: 0, tyreRadius: 300,
};

const tube = (d: number, t: number) => ({ kind: 'roundTube', d, t, id: `rt-${d}`, label: `Round ${d}x${t}` });
type Line = [V3, V3];
const member = (id: string, name: string, lines: Line[], d: number, t = 3) => ({
  type: 'insertPart', id, name, fixed: true,
  part: { format: 'ck-part', version: 1, name, material: 'steel', features: [{ type: 'frame', id: 'F1', profile: tube(d, t), corner: 'butt', lines }] },
});

/** The lower arm as one solid plate with a bore at each joint, so a stress check can put each force on its own bore. */
function lowerArmPlate(c: Corner) {
  const points: Array<{ id: string; x: number; y: number }> = [], entities: Array<Record<string, unknown>> = [];
  const point = (x: number, y: number) => { const id = `p${points.length + 1}`; points.push({ id, x, y }); return id; };
  const [fx, fy] = c.lowerFront, [rx, ry] = c.lowerRear, [bx, by] = c.lowerBall;
  const outline = [point(fx + 30, fy - 22), point(rx - 30, ry - 22), point(bx - 25, by + 25), point(bx + 25, by + 25)];
  outline.forEach((p1, i) => entities.push({ type: 'line', id: `e${i + 1}`, p1, p2: outline[(i + 1) % outline.length] }));
  for (const at of [c.lowerFront, c.lowerRear, c.lowerBall, c.springLower]) entities.push({ type: 'circle', id: `e${entities.length + 1}`, c: point(at[0], at[1]), r: 9 });
  return { type: 'insertPart', id: 'F4', name: 'Lower arm', fixed: true, dz: (c.lowerFront[2] + c.lowerBall[2]) / 2,
    part: { format: 'ck-part', version: 1, name: 'Lower arm', material: 'steel', features: [
      { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points, entities, constraints: [] },
      { type: 'extrude', id: 'F2', op: 'add', sketch: 'F1', end: 'mid', depth: 22 },
    ] } };
}

export function sampleSetup(c: Corner = SAMPLE_CORNER): Setup {
  return { corner: c, bind: { upright: ['F2', 'F3'], lowerArm: ['F4'], upperArm: ['F5'], tieRod: ['F6'], rack: ['F7'] }, travel: [-60, 60], rack: [-25, 25], load: 3000 };
}

export function sampleDoc(c: Corner = SAMPLE_CORNER): PartDoc {
  const [wx, wy, wz] = c.wheelCentre;
  const inboard: Line = [[c.tieInner[0], -c.tieInner[1], c.tieInner[2]], c.tieInner];
  const features = [
    member('F1', 'Chassis', [[c.lowerFront, c.lowerRear], [c.upperFront, c.upperRear], [c.lowerRear, c.upperRear], [c.lowerFront, c.upperFront]], 24),
    member('F2', 'Upright', [[c.lowerBall, c.upperBall], [c.lowerBall, c.wheelCentre], [c.wheelCentre, c.tieOuter]], 28),
    member('F3', 'Wheel', [[[wx, wy - 20, wz], [wx, wy + 20, wz]]], 2 * c.tyreRadius, 24),
    lowerArmPlate(c),
    member('F5', 'Upper arm', [[c.upperFront, c.upperBall], [c.upperRear, c.upperBall]], 22),
    member('F6', 'Tie rod', [[c.tieInner, c.tieOuter]], 16),
    member('F7', 'Steering rack', [inboard], 36),
  ];
  return { format: 'ck-part', version: 1, upAxis: 'z', name: 'Double wishbone suspension', material: 'steel', rollback: null, counters: {}, seq: features.length + 1, features, mechanism: sampleSetup(c) } as unknown as PartDoc;
}
