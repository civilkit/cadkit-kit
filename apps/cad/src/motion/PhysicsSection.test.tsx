import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import type { MotionDoc } from '@kit/motion';
import { createMotionStore } from './store';
import { readPhysicsSettings } from './physicsSettings';
import { PhysicsSection } from './PhysicsSection';

const made: Array<{ world: Record<string, unknown>; bodies: Array<Record<string, unknown>> }> = [];
vi.mock('@kit/physics', () => ({
  createPhysicsWorld: async (world: Record<string, unknown>) => {
    const rec = { world, bodies: [] as Array<Record<string, unknown>> };
    made.push(rec);
    return {
      addBody: (b: Record<string, unknown>) => rec.bodies.push(b),
      addJoint: () => {},
      step: () => {},
      poses: () => new Map(),
      reset: () => {},
      dispose: () => {},
      setGravity: () => {},
      setBodyKind: () => {},
      setMotorVelocity: () => {},
      setTimeScale: () => {},
      isSettled: () => false,
    };
  },
}));

afterEach(cleanup);

function boxMesh(cz: number) {
  return {
    positions: new Float32Array([
      -50, -50, cz - 50,  50, -50, cz - 50,  50, 50, cz - 50, -50, 50, cz - 50,
      -50, -50, cz + 50,  50, -50, cz + 50,  50, 50, cz + 50, -50, 50, cz + 50,
    ]),
    indices: new Uint32Array([
      0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6,
      0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
    ]),
  };
}

describe('PhysicsSection', () => {
  it('uses shared controls, reads material defaults, and persists overrides into doc.motion.physics', async () => {
    const store = createMotionStore();
    let savedMotion: MotionDoc | null = null;
    const attach = (motion: unknown) => {
      store.attach({
        docKey: 'doc1',
        features: [],
        motion,
        solve: async () => ({ drivers: [], poses: [] }),
        sweep: async () => ({ driver: '', from: 0, to: 0, reached: 0, stop: { reason: 'range', value: 0 }, startContacts: [], posesSolved: 0 }),
        components: () => [{ id: 'partA' }],
        bodyMeshes: () => ({ partA: boxMesh(200) }),
        nameOf: (id) => (id === 'partA' ? 'Bracket' : id),
        materialOf: () => 'steel',
        docMaterial: 'al-6061',
        show: () => {},
        copyToLimits: async () => null,
        save: (m) => {
          savedMotion = m;
          attach(m);
        },
      });
    };
    attach(undefined);

    const { getByRole, getByTestId, getByLabelText, unmount } = render(<PhysicsSection store={store} />);
    expect(getByRole('button', { name: 'Play' })).toBeTruthy();
    expect(getByRole('button', { name: 'Reset' })).toBeTruthy();
    expect(getByRole('button', { name: 'Bake to study' })).toBeTruthy();
    expect(getByLabelText('Gravity (-9.81 m/s²)')).toBeTruthy();
    expect(getByLabelText('Ground plane')).toBeTruthy();
    const matesChk = getByLabelText('Use assembly mates') as HTMLInputElement;
    expect(matesChk.checked).toBe(true);

    const partWrap = getByTestId('physics-part-partA');
    const fixedChk = partWrap.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(fixedChk.checked).toBe(false);
    fireEvent.click(fixedChk);
    await waitFor(() => expect(fixedChk.checked).toBe(true));

    expect(savedMotion).not.toBeNull();
    expect(readPhysicsSettings(savedMotion).parts?.partA?.fixed).toBe(true);

    unmount();
  });
});

describe('PhysicsSection up axis', () => {
  async function play(upAxis: 'y' | 'z') {
    const store = createMotionStore();
    const attach = (motion: unknown) => {
      store.attach({
        docKey: 'doc-' + upAxis,
        features: [],
        motion,
        upAxis: () => upAxis,
        solve: async () => ({ drivers: [], poses: [] }),
        sweep: async () => ({ driver: '', from: 0, to: 0, reached: 0, stop: { reason: 'range', value: 0 }, startContacts: [], posesSolved: 0 }),
        components: () => [{ id: 'rubberBall' }],
        bodyMeshes: () => ({ rubberBall: boxMesh(200) }),
        nameOf: () => 'Rubber ball',
        materialOf: () => 'rubber',
        show: () => {},
        copyToLimits: async () => null,
        save: (m) => attach(m),
      });
    };
    attach(undefined);
    made.length = 0;
    const r = render(<PhysicsSection store={store} />);
    fireEvent.click(r.getByLabelText('Ground plane'));
    fireEvent.click(r.getByRole('button', { name: 'Play' }));
    await waitFor(() => expect(made[0]?.bodies.length).toBe(1));
    r.unmount();
    return made[0]!;
  }
  it('pulls down the Z axis and floors there in a Z-up document', async () => {
    const w = await play('z');
    expect(w.world.gravity).toEqual([0, 0, -9.81]);
    expect(w.world.groundZMm).toBe(149);
    expect(w.bodies[0]!.softness).toBeGreaterThan(0);
  });
  it('pulls down the Y axis and floors there in a Y-up document, without the Z-only squash', async () => {
    const w = await play('y');
    expect(w.world.gravity).toEqual([0, -9.81, 0]);
    expect(w.world.groundYMm).toBe(-51);
    expect(w.world.groundZMm ?? null).toBeNull();
    expect(w.bodies[0]!.softness).toBe(0);
  });
});
