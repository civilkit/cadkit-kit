import { describe, expect, it } from 'vitest';
import {
  FULL_ROUND_FACES, chamferTypeOf, endAllowsDraft, endAllowsTwist, filletFullRound, patchFilletFullRound, patchEndScale, endAllowsEndScale, endScaleOf, patchTwist, patchTwistCentre, twistCentreOf, endNeedsDepth, endNeedsObject, endsFor, filletProfileOf, hasOptions, managedPaths, objectRefChoices, objectRefLabel, objectRefPatch,
  objectRefValue, patchChamferType, patchDraft, patchEnd, patchFilletProfile, patchFilletVariable, patchRadii, patchRadiusLaw, addPoint, patchPoints, pointsOf, removePoint, setPoint, MIN_END_RADIUS, radiusLawOf, patchFilletDistances, patchDistance, distancesOf, filletDistances, patchStart, radiiOf, startAllowed, startOf,
  bothWaysOf, endHasBothWays, patchBothWays, cutMissOffers, FILLET_KINDS, filletKindOf, filletKindRefusal, patchFilletKind,
} from './optionRules';
import {
  addStop, centreLineOf, centreLinePatch, guidesPatch, loftGuides, connectorPatch, connectorsOf, patchStop, patchThickenAxis, patchThickenVariable, removeStop, stopsOf, thickenAxisOf, thickenVariable,
} from './surfaceRules';
import './i18n';

describe('end scale', () => {
  it('is for a blind or mid-plane extrude only', () => {
    expect(['blind', 'mid', 'through', 'throughBoth', 'upToNext', 'toObject'].filter(endAllowsEndScale)).toEqual(['blind', 'mid']);
  });
  it('1 removes it; another value drops the draft and the twist; reads as 1 when absent', () => {
    expect(patchEndScale(1)).toEqual({ endScale: null });
    expect(patchEndScale(2)).toEqual({ endScale: 2, draft: null, draftOut: null, twist: null, twistCentre: null });
    expect(endScaleOf({})).toBe(1);
    expect(endScaleOf({ endScale: 0.5 })).toBe(0.5);
  });
  it('choosing through or up to next clears it', () => {
    expect(patchEnd({ endScale: 2 }, 'through').endScale).toBeNull();
    expect(patchEnd({ endScale: 2 }, 'blind').endScale).toBeUndefined();
  });
});

describe('end conditions', () => {
  it('extrude offers the five length ends and To object; the old reference ends are not offered', () => {
    expect(endsFor('extrude')).toEqual(['blind', 'mid', 'through', 'throughBoth', 'upToNext', 'toObject']);
    expect(endsFor('revolve')).toEqual(['blind', 'mid']);
    expect(endsFor('extrude').filter(endNeedsObject)).toEqual(['toObject']);
    expect(endNeedsDepth('toObject')).toBe(false);
    expect(endAllowsDraft('toObject')).toBe(true);
  });
  it('depth only for blind and mid; draft not for mid or through both', () => {
    expect(['blind', 'mid', 'through', 'throughBoth', 'upToNext'].filter(endNeedsDepth)).toEqual(['blind', 'mid']);
    expect(['blind', 'mid', 'through', 'throughBoth', 'upToNext'].filter(endAllowsDraft)).toEqual(['blind', 'through', 'upToNext']);
  });
  it('patchEnd drops what the new end does not read', () => {
    expect(patchEnd({ depth: 4 }, 'through')).toMatchObject({ end: 'through', depth: null });
    expect(patchEnd({ depth: 4, draft: 3, draftOut: true }, 'mid')).toMatchObject({ end: 'mid', draft: null, draftOut: null });
    expect(patchEnd({}, 'blind')).toMatchObject({ end: 'blind', depth: 10 });
    expect(patchEnd({ depth: 7 }, 'blind').depth).toBeUndefined();   // keeps the depth it has
    expect(patchEnd({ depth: 4 }, 'toObject')).toMatchObject({ end: 'toObject', depth: null });
    expect(patchEnd({ endRef: 'F2.C1', endOffset: 2 }, 'blind')).toMatchObject({ endRef: null, endOffset: null });
    expect(patchEnd({ endRef: 'F2.C1', endOffset: 2 }, 'toObject')).not.toHaveProperty('endRef');   // keeps the reference it has
    // a start other than the sketch plane works with blind and To object only
    expect(patchEnd({ start: 'fromObject', startRef: 'F2.C1', startOffset: 1 }, 'mid')).toMatchObject({ start: null, startRef: null, startOffset: null });
    expect(patchEnd({ start: 'fromObject', startRef: 'F2.C1' }, 'toObject')).not.toHaveProperty('start');
    expect(['blind', 'mid', 'through', 'throughBoth', 'upToNext', 'toObject'].filter(startAllowed)).toEqual(['blind', 'toObject']);
  });
  it('the start: the sketch plane, or From object', () => {
    expect(startOf({})).toBe('sketch');
    expect(startOf({ start: 'fromObject' })).toBe('fromObject');
    expect(patchStart('fromObject')).toEqual({ start: 'fromObject' });
    expect(patchStart('sketch')).toEqual({ start: null, startRef: null, startOffset: null });
  });
  it('draft zero removes the draft fields', () => {
    expect(patchDraft({}, 5)).toEqual({ draft: 5 });
    expect(patchDraft({ endScale: 2 }, 5)).toEqual({ draft: 5, endScale: null });
    expect(patchDraft({ draft: 5 }, 0)).toEqual({ draft: null, draftOut: null });
  });
});

describe('chamfer', () => {
  it('uses the wire names the kernel reads', () => {
    expect(chamferTypeOf({})).toBe('equal');
    expect(chamferTypeOf({ chamferType: 'angleDistance' })).toBe('equal');   // not a kernel type: shown as equal until changed
    expect(patchChamferType({ distance: 2 }, 'distances')).toEqual({ chamferType: 'distances', distance2: 2, angle: null });
    expect(patchChamferType({ distance: 2, distance2: 5 }, 'distances').distance2).toBe(5);
    expect(patchChamferType({ distance: 2 }, 'angle')).toEqual({ chamferType: 'angle', distance2: null, angle: 45 });
    expect(patchChamferType({ distance: 2, angle: 30, distance2: 1 }, 'equal')).toEqual({ face: null, flip: null, chamferType: 'equal', distance2: null, angle: null });   // the swap and its face only mean something for two distances / angle
    // a ring of edges round one face measures distance 1 on that face, whichever order each edge lists its faces in
    expect(patchChamferType({ distance: 2, edges: [{ faces: ['R', 'A'] }, { faces: ['B', 'R'] }] }, 'distances')).toMatchObject({ face: 'R', chamferType: 'distances' });
  });
});

describe('fillet two distances', () => {
  it('on starts both distances from the radius and drops what a round fillet reads; off keeps the first as the radius', () => {
    expect(patchFilletDistances({ radius: 3, radii: [1, 2], radiusLaw: 'smooth', profile: 'conic', rho: 0.4 }, true)).toEqual({ filletType: 'distances', distance: 3, distance2: 3, radii: null, radiusLaw: null, profile: null, rho: null, shape: null });
    expect(filletDistances({ filletType: 'distances' })).toBe(true);
    expect(patchDistance({ filletType: 'distances', distance: 3, distance2: 3 }, 1, 5)).toEqual({ distance: 3, distance2: 5 });
    expect(distancesOf({ radius: 2 })).toEqual([2, 2]);
    expect(patchFilletDistances({ filletType: 'distances', distance: 4, distance2: 7 }, false)).toEqual({ filletType: null, radius: 4, distance: null, distance2: null });
  });
  it('variable and full round clear the distances', () => {
    expect(patchFilletVariable({ filletType: 'distances', distance: 4, distance2: 7, radius: 2 }, true)).toMatchObject({ filletType: 'variable', distance: null, distance2: null });
    expect(patchFilletFullRound({ filletType: 'distances', distance: 4 }, true)).toMatchObject({ filletType: 'fullRound', distance: null, distance2: null });
  });
});

describe('fillet type (one choice for constant, variable, two distances, full round)', () => {
  it('reads the type from filletType and moves between any two, keeping the size', () => {
    expect(FILLET_KINDS).toEqual(['constant', 'variable', 'distances', 'fullRound']);
    expect(filletKindOf({ radius: 2 })).toBe('constant');
    expect(filletKindOf({ filletType: 'fullRound' })).toBe('fullRound');
    expect(patchFilletKind({ radius: 2 }, 'constant')).toBeNull();
    expect(patchFilletKind({ radius: 2 }, 'variable')).toEqual({ filletType: 'variable', radii: [2, 2], distance: null, distance2: null });
    const v = { filletType: 'variable', radii: [3, 5], points: [{ at: 0.5, radius: 4 }], radius: 1 };
    const d = patchFilletKind(v, 'distances')!;
    expect(d).toMatchObject({ filletType: 'distances', distance: 3, distance2: 3, radii: null, points: null });
    const f = patchFilletKind({ filletType: 'distances', distance: 4, distance2: 6, radius: 1 }, 'fullRound')!;
    expect(f).toMatchObject({ filletType: 'fullRound', distance: null, distance2: null });
    expect(patchFilletKind({ filletType: 'fullRound', side1: 'a', center: 'b', side2: 'c', radius: 2 }, 'variable')).toMatchObject({ filletType: 'variable', side1: null, center: null, side2: null, radii: [2, 2] });
    expect(patchFilletKind({ filletType: 'distances', distance: 4, distance2: 6 }, 'constant')).toEqual({ filletType: null, radius: 4, distance: null, distance2: null });
  });
  it('gives the kernel reason a type is refused', () => {
    const reply = { fillet: { variableRadius: { ok: false, reason: 'no' }, fullRound: { ok: true } } };
    expect(filletKindRefusal(reply, 'variable')).toBe('no');
    expect(filletKindRefusal(reply, 'fullRound')).toBe('');
    expect(filletKindRefusal(reply, 'constant')).toBe('');
    expect(filletKindRefusal(null, 'variable')).toBe('');
  });
});

describe('fillet', () => {
  it('variable radius keeps the radius as the first of two', () => {
    expect(patchFilletVariable({ radius: 3 }, true)).toEqual({ filletType: 'variable', radii: [3, 3], distance: null, distance2: null });
    expect(patchFilletVariable({ filletType: 'variable', radii: [1, 4] }, false)).toEqual({ filletType: null, radii: null, radiusLaw: null, points: null, radius: 1 });
    expect(patchRadii({ radii: [1, 2] }, 1, 6)).toEqual({ radii: [1, 6] });
    expect(radiusLawOf({})).toBe('linear');
    expect(radiusLawOf({ radiusLaw: 'smooth' })).toBe('smooth');
    expect(patchRadiusLaw('smooth')).toEqual({ radiusLaw: 'smooth' });
    expect(patchRadiusLaw('linear')).toEqual({ radiusLaw: null });
    expect(patchFilletVariable({ radii: [1, 2], radiusLaw: 'smooth' }, false)).toMatchObject({ radiusLaw: null });
    expect(radiiOf({ radius: 2 })).toEqual([2, 2]);
  });
  it('profile carries rho for conic and shape for curvature only', () => {
    expect(patchFilletProfile({}, 'conic')).toEqual({ profile: 'conic', rho: 0.5, shape: null });
    expect(patchFilletProfile({ rho: 0.3 }, 'conic').rho).toBe(0.3);
    expect(patchFilletProfile({}, 'curvature')).toEqual({ profile: 'curvature', rho: null, shape: 0.5 });
    expect(patchFilletProfile({ profile: 'chord' }, 'circular')).toEqual({ profile: null, rho: null, shape: null });
    expect(filletProfileOf({ profile: 'bogus' })).toBe('circular');
  });
});

describe('full round, twist, loft and thicken rules', () => {
  it('full round replaces variable radius and carries three faces', () => {
    expect(filletFullRound({ filletType: 'fullRound' })).toBe(true);
    expect(patchFilletFullRound({ radius: 2 }, true)).toEqual({ filletType: 'fullRound', radii: null, radiusLaw: null, distance: null, distance2: null, profile: null, rho: null, shape: null });
    expect(patchFilletFullRound({}, false)).toEqual({ filletType: null, side1: null, center: null, side2: null });
    expect(patchFilletVariable({ radius: 2, filletType: 'fullRound' }, true)).toMatchObject({ filletType: 'variable', side1: null, center: null, side2: null });
    for (const k of FULL_ROUND_FACES) expect(managedPaths('fillet').has(k)).toBe(true);
  });
  it('twist: zero removes it with its centre, a twist drops the draft, up to next refuses it', () => {
    expect(patchTwist({}, 30)).toEqual({ twist: 30, draft: null, draftOut: null });
    expect(patchTwist({ twist: 30 }, 0)).toEqual({ twist: null, twistCentre: null });
    expect(patchTwistCentre({}, 0, 5)).toEqual({ twistCentre: [5, 0] });
    expect(patchTwistCentre({ twistCentre: [5, 0] }, 0, 0)).toEqual({ twistCentre: null });
    expect(twistCentreOf({})).toEqual([0, 0]);
    expect(patchEnd({ twist: 30, depth: 4 }, 'upToNext')).toMatchObject({ twist: null, twistCentre: null });
    expect(patchEnd({ twist: 30, depth: 4 }, 'mid')).not.toHaveProperty('twist');
    expect(endAllowsTwist('upToNext')).toBe(false);
    expect(managedPaths('extrude').has('twist') && managedPaths('extrude').has('twistCentre')).toBe(true);
  });
  it('loft centre line and connectors', () => {
    expect(centreLinePatch('F5')).toEqual({ centreLine: { sketch: 'F5' } });
    expect(centreLinePatch('')).toEqual({ centreLine: null });
    expect(centreLineOf({ centreLine: { sketch: 'F5' } })).toBe('F5');
    // a curve feature is written {curve: id}; its list key is curve:<id>, a sketch keeps its bare id
    expect(centreLinePatch('curve:F7')).toEqual({ centreLine: { curve: 'F7' } });
    expect(centreLineOf({ centreLine: { curve: 'F7' } })).toBe('curve:F7');
    expect(guidesPatch(['F5', 'curve:F7'])).toEqual({ guides: [{ sketch: 'F5' }, { curve: 'F7' }] });
    expect(loftGuides({ guides: ['F5', { sketch: 'F6' }, { curve: 'F7' }] })).toEqual(['F5', 'F6', 'curve:F7']);
    expect(connectorPatch({}, 3, 1, 0.25)).toEqual({ connectors: [null, 0.25, null] });
    expect(connectorPatch({ connectors: [null, 0.25, null] }, 3, 1, null)).toEqual({ connectors: null });
    expect(connectorPatch({}, 2, 0, 3)).toEqual({ connectors: [1, null] });   // clamped to the profile
    expect(connectorsOf({ connectors: [0, null] }, 3)).toEqual([0, null, null]);
    expect(managedPaths('loft').has('centreLine') && managedPaths('loft').has('connectors')).toBe(true);
  });
  it('variable thicken: ramp on and off, axis, stops between 2 and 6', () => {
    const on = patchThickenVariable({ thickness: 4 }, true);
    expect(on).toEqual({ thickness: null, thicknessAt: { along: [0, 0, 1], stops: [[0, 4], [10, 2]] } });
    const eff = { thicknessAt: (on as { thicknessAt: unknown }).thicknessAt };
    expect(thickenVariable(eff)).toBe(true);
    expect(patchThickenVariable(eff, false)).toEqual({ thicknessAt: null, thickness: 4 });
    expect(patchThickenAxis(eff, 'x')).toEqual({ thicknessAt: { along: [1, 0, 0], stops: [[0, 4], [10, 2]] } });
    expect(thickenAxisOf({ thicknessAt: { along: [1, 1, 0], stops: [] } })).toBe('custom');
    expect(patchStop(eff, 1, 1, 1)).toEqual({ thicknessAt: { along: [0, 0, 1], stops: [[0, 4], [10, 1]] } });
    expect(addStop(eff)).toEqual({ thicknessAt: { along: [0, 0, 1], stops: [[0, 4], [10, 2], [20, 2]] } });
    expect(removeStop(eff, 0)).toEqual({});   // two stops is the least
    let e = eff as Record<string, unknown>;
    for (let i = 0; i < 8; i++) e = { thicknessAt: { ...(e.thicknessAt as object), ...((addStop(e).thicknessAt as object | undefined) ?? {}) } };
    expect(stopsOf(e)).toHaveLength(6);
    expect(managedPaths('thicken').has('thicknessAt')).toBe(true);
  });
});

describe('managed fields', () => {
  it('only the forms that exist', () => {
    expect(['extrude', 'revolve', 'chamfer', 'fillet', 'shell', 'hole', 'rib', 'sweep', 'loft'].filter(hasOptions)).toEqual(['extrude', 'revolve', 'chamfer', 'fillet', 'shell', 'rib', 'sweep', 'loft']);
    expect(managedPaths('shell').has('inside')).toBe(true);   // the kernel reads only `outward`; the old `inside` field is hidden
  });
});

describe('To object references', () => {
  const doc = {
    features: [
      { type: 'sketch', id: 'F1' }, { type: 'extrude', id: 'F2', op: 'newBody', body: 'Base' },
      { type: 'plane', id: 'P1', name: 'Lid' }, { type: 'extrude', id: 'F4' }, { type: 'plane', id: 'P2' },
    ],
  };
  it('the choices: the three planes, the Plane features before the feature, and the named bodies (not for a start)', () => {
    const c = objectRefChoices(doc as never, 'F4', null, true);
    expect(c.map(([v]) => v)).toEqual(['', 'std:front', 'std:top', 'std:right', 'feature:P1', 'body:Base']);
    expect(objectRefChoices(doc as never, 'F4', null, false).map(([v]) => v)).not.toContain('body:Base');
    // a picked face or point is kept at the top so the list shows it
    expect(objectRefChoices(doc as never, 'F4', { kind: 'face', id: 'F2.C1' }, true)[0]).toEqual(['picked', 'Face F2.C1']);
  });
  it('a choice becomes a reference and back', () => {
    expect(objectRefPatch('std:top')).toEqual({ kind: 'std', id: 'top' });
    expect(objectRefPatch('feature:P1')).toEqual({ kind: 'feature', id: 'P1' });
    expect(objectRefPatch('body:Base')).toEqual({ kind: 'body', name: 'Base' });
    expect(objectRefValue({ kind: 'body', name: 'Base' })).toBe('body:Base');
    expect(objectRefValue({ kind: 'std', id: 'top' })).toBe('std:top');
    expect(objectRefValue({ kind: 'face', id: 'F2.C1' })).toBe('picked');
    expect(objectRefValue(undefined)).toBe('');
  });
  it('labels say what the reference is in words', () => {
    expect(objectRefLabel(doc as never, 'F2.C1')).toBe('Face F2.C1');
    expect(objectRefLabel(doc as never, { kind: 'face', id: 'F2.C1' })).toBe('Face F2.C1');
    expect(objectRefLabel(doc as never, { kind: 'std', id: 'top' })).toBe('Top Plane');
    expect(objectRefLabel(doc as never, { kind: 'feature', id: 'P1' })).toBe('Lid');
    expect(objectRefLabel(doc as never, { kind: 'body', name: 'Base' })).toBe('Body Base');
    expect(objectRefLabel(doc as never, { kind: 'vertex', faces: ['A', 'B', 'C'], at: [1, 2, 3] })).toBe('Corner at (1, 2, 3)');
    expect(objectRefLabel(doc as never, { kind: 'sketchPoint', sketch: 'F1', point: 'p3' })).toBe('Point p3 of F1');
    expect(objectRefLabel(doc as never, null)).toBe('');
  });
});

describe('through all, both directions', () => {
  it('the Both directions box is for Through all only, and ticked for a through-both end', () => {
    expect(['blind', 'mid', 'through', 'throughBoth', 'upToNext', 'toObject'].filter(endHasBothWays)).toEqual(['through', 'throughBoth']);
    expect(bothWaysOf({ end: 'throughBoth' })).toBe(true);
    expect(bothWaysOf({ end: 'through' })).toBe(false);
    expect(bothWaysOf({})).toBe(false);
  });
  it('ticking it makes the end through-both and drops the flip and the draft (the kernel refuses a drafted through-both); unticking goes back to one way', () => {
    expect(patchBothWays({ end: 'through', flip: true, draft: 3 }, true)).toMatchObject({ end: 'throughBoth', flip: null, draft: null, draftOut: null, depth: null });
    expect(patchBothWays({ end: 'throughBoth' }, false)).toMatchObject({ end: 'through', depth: null });
  });
  it('a cut that misses: Flip when the body may lie the other way, and Both directions too for Through all', () => {
    expect(cutMissOffers({ end: 'through' }, 'away')).toEqual({ flip: true, both: true });
    expect(cutMissOffers({ end: 'blind' }, 'away')).toEqual({ flip: true, both: false });
    expect(cutMissOffers({ end: 'upToNext' }, 'both')).toEqual({ flip: true, both: false });
    expect(cutMissOffers({ end: 'through' }, null)).toEqual({ flip: true, both: true });
    // the whole body is on the side the cut already goes: flipping would cut air
    expect(cutMissOffers({ end: 'through' }, 'toward')).toEqual({ flip: false, both: false });
    // no direction to flip
    expect(cutMissOffers({ end: 'throughBoth' }, 'away')).toEqual({ flip: false, both: false });
    expect(cutMissOffers({ end: 'mid' }, 'away')).toEqual({ flip: false, both: false });
    expect(cutMissOffers({ end: 'toObject' }, 'away')).toEqual({ flip: false, both: false });
  });
});

import { dir1Of, dir2Of, dir2Offered, patchDirs, negateOffset, splitFlipPatch } from './optionRules';
describe('Direction 2 of a blind extrude', () => {
  const base = { sketch: 'S1', end: 'blind', depth: 10 };
  it('is the From object start at a point of the sketch itself, moved back', () => {
    const p = patchDirs(base, 10, 50, 'p0');
    expect(p).toEqual({ depth: 60, start: 'fromObject', startRef: { kind: 'sketchPoint', sketch: 'S1', point: 'p0' }, startOffset: -50 });
    const eff = { ...base, ...p };
    expect(dir2Of(eff)).toBe(50);
    expect(dir1Of(eff)).toBe(10);
  });
  it('0 goes back to the plain sketch-plane start', () => {
    const eff = { ...base, ...patchDirs(base, 10, 50, 'p0') };
    expect(patchDirs(eff, 10, 0, 'p0')).toEqual({ start: null, startRef: null, startOffset: null, depth: 10 });
  });
  it('a start of the user\'s own is not read as direction 2 and the field is not offered over it', () => {
    const own = { ...base, start: 'fromObject', startRef: { kind: 'face', id: 'F1.S1' }, startOffset: -5 };
    expect(dir2Of(own)).toBe(0);
    expect(dir2Offered(own, 'blind', 'p0')).toBe(false);
    expect(dir2Offered(base, 'blind', 'p0')).toBe(true);
    expect(dir2Offered(base, 'mid', 'p0')).toBe(false);
    expect(dir2Offered({ ...base, depth: 'w' }, 'blind', 'p0')).toBe(false);
  });
});

describe('radius points of a variable fillet', () => {
  it('reads the points of a feature and ignores anything that is not one', () => {
    expect(pointsOf({})).toEqual([]);
    expect(pointsOf({ points: [{ at: 0.5, radius: 3 }, null, 4, { at: 0.2 }] })).toEqual([{ at: 0.5, radius: 3 }]);
  });
  it('orders them along the edge and drops those the kernel would refuse (too near an end or each other)', () => {
    expect(patchPoints([{ at: 0.7, radius: 2 }, { at: 0.2, radius: 3 }])).toEqual({ points: [{ at: 0.2, radius: 3 }, { at: 0.7, radius: 2 }] });
    expect(patchPoints([{ at: 0.0005, radius: 2 }, { at: 0.5, radius: 3 }, { at: 0.5004, radius: 3 }, { at: 0.9995, radius: 3 }])).toEqual({ points: [{ at: 0.5, radius: 3 }] });
    expect(patchPoints([])).toEqual({ points: null });
  });
  it('keeps an expression as written and does not reorder around it', () => {
    expect(patchPoints([{ at: 'h/2', radius: 3 }, { at: 0.2, radius: 1 }])).toEqual({ points: [{ at: 'h/2', radius: 3 }, { at: 0.2, radius: 1 }] });
  });
  it('adds a point halfway at the mean radius, moves a second one aside, removes and edits by index', () => {
    const eff = { filletType: 'variable', radii: [2, 4] };
    expect(addPoint(eff)).toEqual({ points: [{ at: 0.5, radius: 3 }] });
    const two = addPoint({ ...eff, points: [{ at: 0.5, radius: 3 }] });
    expect(two.points).toEqual([{ at: 0.25, radius: 2.5 }, { at: 0.5, radius: 3 }]);   // the widest gap (the first one, on a tie), at the mean of its neighbours
    expect(removePoint({ points: [{ at: 0.2, radius: 1 }, { at: 0.6, radius: 2 }] }, 0)).toEqual({ points: [{ at: 0.6, radius: 2 }] });
    expect(removePoint({ points: [{ at: 0.2, radius: 1 }] }, 0)).toEqual({ points: null });
    expect(setPoint({ points: [{ at: 0.6, radius: 2 }, { at: 0.2, radius: 1 }] }, 0, 'at', 0.1)).toEqual({ points: [{ at: 0.1, radius: 2 }, { at: 0.2, radius: 1 }] });
  });
  it('the default point goes in the widest gap at the mean of the radii beside it, so the kernel does not refuse it', () => {
    const eff = { filletType: 'variable', radii: [1, 2], points: [{ at: 0.5, radius: 4 }] };
    expect(addPoint(eff).points).toEqual([{ at: 0.25, radius: 2.5 }, { at: 0.5, radius: 4 }]);   // not (0.6, 1.5): that is a steep dip next to the 4 mm point; the two gaps tie, the first wins
    const three = addPoint({ ...eff, ...addPoint(eff) });   // the next goes in the widest gap left, 0.5 to 1, at (4 + 2) / 2
    expect((three.points as Array<{ at: number; radius: number }>).map((p) => [p.at, p.radius])).toEqual([[0.25, 2.5], [0.5, 4], [0.75, 3]]);   // each neighbour pair differs by at most what its own neighbours do
    expect(addPoint({ filletType: 'variable', radii: [1, 6] })).toEqual({ points: [{ at: 0.5, radius: 3.5 }] });
  });
  it('never writes a 0 end radius, and turning variable radius off clears the points', () => {
    expect(patchRadii({ radii: [2, 3] }, 1, 0)).toEqual({ radii: [2, MIN_END_RADIUS] });
    expect(patchFilletVariable({ filletType: 'variable', radii: [1, 2], points: [{ at: 0.5, radius: 1 }] }, false)).toMatchObject({ points: null });
  });
});

describe('split: Swap the sides keeps the plane', () => {
  it('negates a number, an expression (and back), leaves an empty or zero offset alone', () => {
    expect(splitFlipPatch({ offset: 4 }, true)).toEqual({ flip: true, offset: -4 });
    expect(splitFlipPatch({ offset: -4 }, false)).toEqual({ flip: null, offset: 4 });
    expect(splitFlipPatch({}, true)).toEqual({ flip: true });
    expect(splitFlipPatch({ offset: 0 }, true)).toEqual({ flip: true });
    expect(negateOffset('=H/2')).toBe('=-(H/2)');
    expect(negateOffset('=-(H/2)')).toBe('=H/2');
    expect(negateOffset('7')).toBe(-7);
  });
});
