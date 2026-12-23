import { describe, it, expect } from 'vitest';
import {
  planeCoords, planeToWorld, rayPlane, nearestSketchPoint,
  sketchEditPolylines, sketchPointWorld, sketchFitView, sketchFitParts, sketchEditFit, lookAngleDeg, pointsInView,
} from './sketchedit';
import type { Frame } from './layers';

const FRONT: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const FRONT_UP: Frame = { o: [10, 20, 30], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
// A tilted plane: normal along +x, in-plane axes y and z.
const SIDE: Frame = { o: [5, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] };

describe('planeCoords / planeToWorld', () => {
  it('projects a world point to plane coordinates through the frame', () => {
    expect(planeCoords(FRONT, [3, 4, 99])).toEqual([3, 4]);
    expect(planeCoords(FRONT_UP, [13, 24, 123])).toEqual([3, 4]);
    expect(planeCoords(SIDE, [5, 7, 9])).toEqual([7, 9]);
  });

  it('planeToWorld is the inverse of planeCoords', () => {
    const w = planeToWorld(FRONT_UP, 3, 4);
    expect(planeCoords(FRONT_UP, w)).toEqual([3, 4]);
    const w2 = planeToWorld(SIDE, 7, 9);
    expect(planeCoords(SIDE, w2)).toEqual([7, 9]);
  });
});

describe('rayPlane', () => {
  it('intersects a ray heading at the plane', () => {
    // Straight down the +z axis at (3, 4): hits the front plane at u=3, v=4.
    expect(rayPlane([3, 4, 10], [0, 0, -1], FRONT)).toEqual([3, 4]);
  });

  it('works for an oblique ray and a offset plane', () => {
    const hit = rayPlane([13, 24, 40], [0, 0, -1], FRONT_UP);
    expect(hit).not.toBeNull();
    expect(hit![0]).toBeCloseTo(3, 9);
    expect(hit![1]).toBeCloseTo(4, 9);
  });

  it('works for a side plane (normal along x)', () => {
    const hit = rayPlane([20, 7, 9], [-1, 0, 0], SIDE);
    expect(hit![0]).toBeCloseTo(7, 9);
    expect(hit![1]).toBeCloseTo(9, 9);
  });

  it('a ray parallel to the plane misses', () => {
    expect(rayPlane([0, 0, 10], [1, 0, 0], FRONT)).toBeNull();
  });
});

describe('nearestSketchPoint', () => {
  const pts = [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 100, y: 0 },
    { id: 'c', x: 100, y: 80 },
  ];

  it('picks the closest point inside the radius', () => {
    expect(nearestSketchPoint(3, 1, pts, 10)).toBe('a');
    expect(nearestSketchPoint(95, 5, pts, 10)).toBe('b');
    expect(nearestSketchPoint(103, 77, pts, 10)).toBe('c');
  });

  it('returns null when nothing is close enough', () => {
    expect(nearestSketchPoint(50, 50, pts, 10)).toBeNull();
  });
});

describe('sketchEditPolylines / sketchPointWorld', () => {
  const sketch = {
    points: [
      { id: 'O', x: 0, y: 0 },
      { id: 'p1', x: 10, y: 0 },
      { id: 'p2', x: 10, y: 10 },
    ],
    entities: [
      { id: 'e1', type: 'line', p1: 'O', p2: 'p1' },
      { id: 'e2', type: 'line', p1: 'p1', p2: 'p2' },
    ],
  };

  it('draws the solved entities in world space through the frame', () => {
    const polys = sketchEditPolylines(sketch, FRONT_UP);
    expect(polys).toHaveLength(2);
    expect(polys[0]).toEqual([[10, 20, 30], [20, 20, 30]]);
    expect(polys[1]).toEqual([[20, 20, 30], [20, 30, 30]]);
  });

  it('splits solid and construction entities (construction is drawn dashed by the viewport)', () => {
    const mixed = { ...sketch, entities: [sketch.entities[0], { ...sketch.entities[1], construction: true }] };
    expect(sketchEditPolylines(mixed, FRONT_UP, 'solid')).toEqual([[[10, 20, 30], [20, 20, 30]]]);
    expect(sketchEditPolylines(mixed, FRONT_UP, 'construction')).toEqual([[[20, 20, 30], [20, 30, 30]]]);
    expect(sketchEditPolylines(mixed, FRONT_UP)).toHaveLength(2);
  });

  it('gives world positions for every point', () => {
    const world = sketchPointWorld(sketch.points, FRONT);
    expect(world).toEqual([
      { id: 'O', xyz: [0, 0, 0] },
      { id: 'p1', xyz: [10, 0, 0] },
      { id: 'p2', xyz: [10, 10, 0] },
    ]);
  });
});

import { lookNormalPose } from './sketchedit';

describe('lookNormalPose', () => {
  const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  it('looks at the plane from its +normal side, whether or not a body sits in front of or behind it', () => {
    // the pose takes no body at all: a plane with an extruded solid on either side and a bare one give the same camera
    const bare = lookNormalPose(frame, [3, 4, 0], 50);
    expect(bare.position).toEqual([3, 4, 50]);
    expect(bare.dir[2]).toBe(-1);
    expect(bare.up).toEqual([0, 1, 0]);
  });
  it('follows a tilted or flipped frame (the sketch reads the right way round)', () => {
    const flipped = { o: [0, 0, 0], x: [-1, 0, 0], y: [0, 1, 0], z: [0, 0, -1] };
    const p = lookNormalPose(flipped, [0, 0, 5], 10);
    expect(p.position[2]).toBe(-5);
    expect(p.dir[2]).toBe(1);
    const tilt = lookNormalPose({ o: [0, 0, 0], x: [1, 0, 0], y: [0, 0.6, 0.8], z: [0, -0.8, 0.6] }, [0, 0, 0], 5);
    expect(tilt.position[1]).toBeCloseTo(-4); expect(tilt.position[2]).toBeCloseTo(3);
  });
});

describe('lookNormalPose keeps the screen up of the view before the sketch', () => {
  // a side face of a part (normal +X) whose own axes the kernel chose with x along world Y and y along world Z, or the other way round
  const right = { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] };
  const turned = { o: [0, 0, 0], x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0] };   // the same face with its axes a quarter turn round
  it('a vertical face stays upright (+Z up) whichever way its own axes run', () => {
    expect(lookNormalPose(right, [0, 0, 0], 10, [0, 0, 1]).up).toEqual([0, 0, 1]);
    const p = lookNormalPose(turned, [0, 0, 0], 10, [0, 0, 1]);
    expect(p.up[2]).toBeCloseTo(1); expect(p.up[1]).toBeCloseTo(0);
    expect(lookNormalPose(turned, [0, 0, 0], 10).up).toEqual([0, 1, 0]);   // without the previous view: the sketch's own Y, as before
  });
  it('a tilted previous up is projected into the face plane', () => {
    const p = lookNormalPose(turned, [0, 0, 0], 10, [0.5, 0, 0.8]);
    expect(p.up[0]).toBeCloseTo(0); expect(p.up[2]).toBeCloseTo(1);
  });
  it('a face seen from straight above (up along its normal) falls back to the sketch\'s own Y', () => {
    const top = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    expect(lookNormalPose(top, [0, 0, 0], 10, [0, 0, 1]).up).toEqual([0, 1, 0]);
  });
  it('a top face entered from a view that had +Y up the screen keeps +Y up', () => {
    const top = { o: [0, 0, 0], x: [0, 1, 0], y: [-1, 0, 0], z: [0, 0, 1] };
    const p = lookNormalPose(top, [0, 0, 0], 10, [0, 1, 0.3]);
    expect(p.up[1]).toBeCloseTo(1); expect(p.up[0]).toBeCloseTo(0);
  });
});

describe('lookAngleDeg', () => {
  it('is 0 looking straight at the plane from either side and grows as the view tilts', () => {
    expect(lookAngleDeg([0, 0, -5], [0, 0, 1])).toBeCloseTo(0);
    expect(lookAngleDeg([0, 0, 5], [0, 0, 1])).toBeCloseTo(0);
    expect(lookAngleDeg([1, 0, -1], [0, 0, 1])).toBeCloseTo(45);
    expect(lookAngleDeg([1, 0, 0], [0, 0, 1])).toBeCloseTo(90);
    expect(lookAngleDeg([-1, -1, -1], [0, 0, 1])).toBeCloseTo(54.74, 1);
  });
});

describe('sketchFitView (Fit inside a sketch)', () => {
  const sk = (points: unknown[], entities: unknown[] = []) => ({ points, entities, constraints: [] }) as never;
  const O = { id: 'O', x: 0, y: 0, fixed: true };
  it('an empty sketch gets a 100 mm view around the plane origin', () => {
    const v = sketchFitView(sk([O]), FRONT_UP);
    expect(v.empty).toBe(true);
    expect(v.center).toEqual([10, 20, 30]);
    expect(v.radius).toBe(50);
  });
  it('frames the entities, not the origin point, the body or the planes', () => {
    const pts = [O, { id: 'a', x: 10, y: 10 }, { id: 'b', x: 30, y: 10 }, { id: 'c', x: 30, y: 20 }, { id: 'd', x: 10, y: 20 }];
    const ents = [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
    const v = sketchFitView(sk(pts, ents), FRONT);
    expect(v.empty).toBe(false);
    expect(v.center[0]).toBeCloseTo(20); expect(v.center[1]).toBeCloseTo(15);
    expect(v.radius).toBeCloseTo(Math.hypot(20, 10) / 2);
  });
  it('a single point still gets a few mm of room', () => {
    const v = sketchFitView(sk([O, { id: 'a', x: 5, y: 5 }]), FRONT);
    expect(v.center[0]).toBeCloseTo(5);
    expect(v.radius).toBeGreaterThanOrEqual(2);
  });
});

describe('sketchFitView ignores a construction axis that runs far past the profile', () => {
  const O = { id: 'O', x: 0, y: 0, fixed: true };
  // a 10 x 4 mm slot outline plus a long construction line (the axis) from x = -400 to 400
  const pts = [O, { id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 }, { id: 'c', x: 10, y: 4 }, { id: 'd', x: 0, y: 4 }, { id: 'x1', x: -400, y: 2 }, { id: 'x2', x: 400, y: 2 }];
  const outline = [['e1', 'a', 'b'], ['e2', 'b', 'c'], ['e3', 'c', 'd'], ['e4', 'd', 'a']].map(([id, p1, p2]) => ({ id, type: 'line', p1, p2 }));
  const axis = { id: 'e5', type: 'line', p1: 'x1', p2: 'x2', construction: true };
  const sk = (entities: unknown[]) => ({ points: pts, entities, constraints: [] }) as never;
  it('frames the profile, centred on it', () => {
    const v = sketchFitView(sk([...outline, axis]), FRONT);
    expect(v.center[0]).toBeCloseTo(5); expect(v.center[1]).toBeCloseTo(2);
    expect(v.radius).toBeCloseTo(Math.hypot(10, 4) / 2);
  });
  it('a sketch of construction alone is framed whole', () => {
    const v = sketchFitView(sk([axis]), FRONT);
    expect(v.radius).toBeGreaterThan(300);
  });
  it('the points only the construction line uses are not Fit points either', () => {
    const parts = sketchFitParts(sk([...outline, axis]), FRONT);
    expect(parts.points.map((p) => p.id)).not.toContain('x1');
    expect(parts.points.map((p) => p.id)).toContain('a');
  });
});

describe('sketchEditFit (what Fit does with the viewport\'s edit record)', () => {
  const record = (points: unknown[], entities: unknown[]) => ({ featureId: 'F1', frame: FRONT, sketch: { points, entities } }) as never;
  it('takes the record, not just its sketch: no throw (entities.map of undefined) and the same framing', () => {
    const pts = [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'a', x: 10, y: 10 }, { id: 'b', x: 30, y: 20 }];
    const ents = [{ id: 'e1', type: 'line', p1: 'a', p2: 'b' }];
    const v = sketchEditFit(record(pts, ents));
    expect(v.empty).toBe(false);
    expect(v.center[0]).toBeCloseTo(20); expect(v.center[1]).toBeCloseTo(15);
    expect(v).toEqual(sketchFitView({ points: pts, entities: ents, constraints: [] } as never, FRONT));
  });
  it('an empty edit frames 100 mm around the plane origin', () => {
    const v = sketchEditFit(record([{ id: 'O', x: 0, y: 0, fixed: true }], []));
    expect(v.empty).toBe(true);
    expect(v.radius).toBe(50);
  });
  it('the viewport source passes the record\'s sketch part, never the record', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('packages/viewport/src/viewport.ts', 'utf8');
    expect(src).not.toMatch(/sketchFitView\(this\.sketchEdit\b/);
    expect(src).toMatch(/sketchEditFit\(\{ frame: this\.sketchEdit\.frame as never, sketch: this\.sketchEdit\.sketch \}\)/);
  });
});

import { keepsSketchDrag } from './sketchedit';
describe('keepsSketchDrag (a point drag lives through the solver frames of its sketch)', () => {
  const view = (featureId: string, ids: string[]) => ({ featureId, sketch: { points: ids.map((id) => ({ id })) } });
  it('the next frame of the same sketch with the point keeps the drag', () => {
    expect(keepsSketchDrag('p1', view('F1', ['p1']), view('F1', ['O', 'p1']))).toBe(true);
  });
  it('no drag, the overlay closing, another sketch or the point gone end it', () => {
    expect(keepsSketchDrag(null, view('F1', ['p1']), view('F1', ['p1']))).toBe(false);
    expect(keepsSketchDrag('p1', view('F1', ['p1']), null)).toBe(false);
    expect(keepsSketchDrag('p1', null, view('F1', ['p1']))).toBe(false);
    expect(keepsSketchDrag('p1', view('F1', ['p1']), view('F2', ['p1']))).toBe(false);
    expect(keepsSketchDrag('p1', view('F1', ['p1']), view('F1', ['p2']))).toBe(false);
  });
});

describe('pointsInView (is the sketch inside the view)', () => {
  it('true when every point is inside the picture and in front of the camera', () => {
    expect(pointsInView([[0, 0, 0.5], [0.9, -0.9, 0.2]])).toBe(true);
  });
  it('false when one point is outside the picture or behind the camera, and for no points', () => {
    expect(pointsInView([[0, 0, 0.5], [1.2, 0, 0.5]])).toBe(false);
    expect(pointsInView([[0, 0, 0.5], [0, -1.01, 0.5]])).toBe(false);
    expect(pointsInView([[0, 0, 1.5]])).toBe(false);
    expect(pointsInView([])).toBe(false);
  });
  it('a point right at the edge is outside (a small margin keeps the sketch off the border)', () => {
    expect(pointsInView([[0.99, 0, 0]])).toBe(false);
    expect(pointsInView([[0.97, 0, 0]])).toBe(true);
  });
});


describe('lookNormalPose never leaves the sketch on a slant', () => {
  // the home (iso) view looks along (-1, 1, -1) in a Z-up part: the screen's up leans across every standard plane
  const isoUp = [-1 / Math.sqrt(6), 1 / Math.sqrt(6), 2 / Math.sqrt(6)];
  const planes = {
    top: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] },
    front: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] },
    right: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] },
  };
  for (const [name, frame] of Object.entries(planes)) it(`${name} plane entered from the home view has its own X across the screen`, () => {
    expect(lookNormalPose(frame, [0, 0, 0], 10, isoUp).up).toEqual(frame.y);
  });
  it('a view a little off an axis settles on that axis', () => {
    expect(lookNormalPose(planes.top, [0, 0, 0], 10, [0.9, 0.3, 0.2]).up).toEqual([1, 0, 0]);
  });
});
