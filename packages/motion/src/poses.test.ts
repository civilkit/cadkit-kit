import { describe, expect, it } from 'vitest';
import { newPoseId, poseTargets, readNamedPoses, uniquePoseName, withNamedPose, withoutNamedPose } from './poses';

describe('named poses', () => {
  it('reads the poses of doc.motion and skips what cannot be one', () => {
    const motion = { poses: [
      { id: 'pose1', name: 'Open', values: { F3: 40, F4: 'x', F5: Infinity } },
      { id: 'pose2', values: { F3: 0 } },
      { id: 'pose3', name: 'Empty', values: {} },
      { id: 'pose1', name: 'Duplicate', values: { F3: 1 } },
      { name: 'No id', values: { F3: 1 } },
      null, 7,
    ] };
    expect(readNamedPoses(motion)).toEqual([{ id: 'pose1', name: 'Open', values: { F3: 40 } }, { id: 'pose2', name: 'pose2', values: { F3: 0 } }]);
    for (const none of [undefined, null, 5, {}, { poses: 'x' }]) expect(readNamedPoses(none)).toEqual([]);
  });
  it('ids and names stay different from the ones in use', () => {
    expect(newPoseId([])).toBe('pose1');
    expect(newPoseId([{ id: 'pose1' }, { id: 'pose3' }])).toBe('pose4');   // one more than the count is taken, so the next free one
    expect(newPoseId([{ id: 'pose2' }])).toBe('pose3');
    expect(uniquePoseName([], 'Open')).toBe('Open');
    expect(uniquePoseName([{ name: 'Open' }], ' open ')).toBe('open 2');
    expect(uniquePoseName([{ name: 'Open' }, { name: 'Open 2' }], 'Open')).toBe('Open 3');
    expect(uniquePoseName([{ name: 'Open' }], 'Open', 'Open')).toBe('Open');   // renaming a pose to its own name is not a clash
    expect(uniquePoseName([], '   ')).toBe('Pose');
  });
  it('adds, replaces and removes by id, keeping the order', () => {
    const a = { id: 'pose1', name: 'A', values: { F3: 1 } }, b = { id: 'pose2', name: 'B', values: { F3: 2 } };
    let motion: Record<string, unknown> = { poses: withNamedPose({}, a) };
    motion = { poses: withNamedPose(motion, b) };
    expect(readNamedPoses(motion).map((p) => p.id)).toEqual(['pose1', 'pose2']);
    motion = { poses: withNamedPose(motion, { ...a, name: 'A2' }) };
    expect(readNamedPoses(motion).map((p) => p.name)).toEqual(['A2', 'B']);
    expect(withoutNamedPose(motion, 'pose1').map((p) => p.id)).toEqual(['pose2']);
    expect(withoutNamedPose(motion, 'nope')).toHaveLength(2);
  });
  it('going to a pose: values for the drivers that exist, held to their range, and the mates that are gone counted', () => {
    const pose = { id: 'pose1', name: 'Open', values: { F3: 150, F4: 20, GONE: 5 } };
    const r = poseTargets(pose, [{ mate: 'F3' }, { mate: 'F4' }], (m) => (m === 'F3' ? { min: 0, max: 100 } : null));
    expect(r.values).toEqual({ F3: 100, F4: 20 });
    expect(r.missing).toEqual(['GONE']);
    expect(poseTargets(pose, [], undefined)).toEqual({ values: {}, missing: ['F3', 'F4', 'GONE'] });
  });
});
