import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, cleanup } from '@testing-library/preact';
import type { MotionDoc } from '@kit/motion';
import { createPhysicsWorld } from '@kit/physics';
import { MotionTimeline } from './MotionTimeline';
import { motionCommands, type MotionActions } from './motionCommands';
import { createMotionStore } from './store';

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

const dummyClip = {
  show: () => {},
  capture: async () => null,
  recorder: () => null,
  supports: () => false,
  save: async () => {},
};

describe('bakePhysicsStudy (hand-worked free-fall + timeline playback)', () => {
  it('bakes a physics free-fall run into a motion study matching z(t) = z0 - 0.5*g*t^2 and enables timeline Play, scrub and Export clip after reload', async () => {
    const world = await createPhysicsWorld({ gravity: [0, 0, -9.81] });
    world.addBody({ id: 'partA', mesh: boxMesh(1000), kind: 'dynamic', density: 2700, linearDamping: 0 });
    const frames = [world.poses()];
    for (let f = 1; f <= 12; f++) {
      world.step(1 / 30);
      frames.push(world.poses());
    }
    world.dispose();

    const solveSpy = vi.fn(async () => ({ drivers: [], poses: [] }));
    const store = createMotionStore();
    let savedMotion: MotionDoc | null = null;
    const attach = (motion: unknown) => {
      store.attach({
        docKey: 'doc-bake',
        kernel: 'test-kernel',
        features: [],
        motion,
        solve: solveSpy,
        sweep: async () => ({ driver: '', from: 0, to: 0, reached: 0, stop: { reason: 'range', value: 0 }, startContacts: [], posesSolved: 0 }),
        components: () => [{ id: 'partA' }],
        bodyMeshes: () => ({ partA: boxMesh(1000) }),
        nameOf: (id) => id,
        show: () => {},
        copyToLimits: async () => null,
        save: (m) => {
          savedMotion = m;
          attach(m);
        },
        clip: dummyClip,
      });
    };
    attach(undefined);

    const study = store.bakePhysicsStudy('Drop test', 0.4, frames);
    expect(study).not.toBeNull();
    expect(study!.name).toBe('Drop test');
    expect(savedMotion).not.toBeNull();

    // Reload into a fresh MotionStore from serialized JSON (simulating file reload)
    const reloaded = JSON.parse(JSON.stringify(savedMotion));
    const store2 = createMotionStore();
    const solveSpy2 = vi.fn(async () => ({ drivers: [], poses: [] }));
    store2.attach({
      docKey: 'doc-bake',
      kernel: 'test-kernel',
      features: [],
      motion: reloaded,
      solve: solveSpy2,
      sweep: async () => ({ driver: '', from: 0, to: 0, reached: 0, stop: { reason: 'range', value: 0 }, startContacts: [], posesSolved: 0 }),
      components: () => [{ id: 'partA' }],
      bodyMeshes: () => ({ partA: boxMesh(1000) }),
      nameOf: (id) => id,
      show: () => {},
      copyToLimits: async () => null,
      save: () => {},
      clip: dummyClip,
    });
    store2.selectStudy(study!.id);

    // Render MotionTimeline on the reloaded baked study: Play, scrub, Export clip must all be enabled,
    // and neither "Solve again" nor "No keys yet" should appear.
    const tl = render(<MotionTimeline store={store2} embedded hasClip />);
    const playBtn = tl.getByRole('button', { name: 'Play' }) as HTMLButtonElement;
    const scrub = tl.getByLabelText('Time') as HTMLInputElement;
    const exportBtn = tl.getByRole('button', { name: 'Export clip' }) as HTMLButtonElement;
    expect(playBtn.disabled).toBe(false);
    expect(scrub.disabled).toBe(false);
    expect(exportBtn.disabled).toBe(false);
    expect(tl.container.querySelector('[data-resolve]')).toBeNull();
    expect(tl.container.querySelector('[data-baked]')).not.toBeNull();
    expect(tl.container.textContent).not.toContain('No keys yet');
    tl.unmount();

    // Verify cached frames load with 0 kernel calls on build() and match analytical free-fall dz = -0.5 * g * t^2
    solveSpy2.mockClear();
    const built = await store2.build();
    expect(built).not.toBeNull();
    expect(solveSpy2).not.toHaveBeenCalled();
    expect(built!.deltas.length).toBe(13);

    const dzEndMm = built!.deltas[12]!.get('partA')!.t[2]!;
    const expectedDzMm = -0.5 * 9.81 * 0.4 * 0.4 * 1000; // -784.8 mm
    expect(dzEndMm).toBeGreaterThan(expectedDzMm - 25);
    expect(dzEndMm).toBeLessThan(expectedDzMm + 25);
  });

  it('blocks Key, double-click keying, Auto key, and the ribbon Key command on a baked physics study so the baked motion is preserved', async () => {
    const frames = [
      new Map([['partA', { r: [0, 0, 0, 1] as [number, number, number, number], t: [0, 0, 0] as [number, number, number] }]]),
      new Map([['partA', { r: [0, 0, 0, 1] as [number, number, number, number], t: [0, 0, -50] as [number, number, number] }]]),
    ];
    const driver = { mate: 'M1', kind: 'angle' as const, unit: 'deg' as const, value: 0, min: 0, max: 110 };
    const solveSpy = vi.fn(async () => ({ drivers: [driver], poses: [] }));
    const store = createMotionStore();
    const attach = (motion: unknown) => {
      store.attach({
        docKey: 'doc-bake-key',
        kernel: 'test-kernel',
        features: [],
        motion,
        solve: solveSpy,
        sweep: async () => ({ driver: 'M1', from: 0, to: 110, reached: 110, stop: { reason: 'range', value: 110 }, startContacts: [], posesSolved: 1 }),
        components: () => [{ id: 'partA' }],
        bodyMeshes: () => ({ partA: boxMesh(0) }),
        nameOf: (id) => id,
        show: () => {},
        copyToLimits: async () => null,
        save: (m) => attach(m),
        clip: dummyClip,
      });
    };
    attach(undefined);
    store.drivers.value = [driver];

    const study = store.bakePhysicsStudy('Baked hinge', 0.5, frames);
    expect(study).not.toBeNull();
    solveSpy.mockClear();

    // A baked run has no slider values of its own: no Key row (it would read the slider, not the baked angle), no
    // "collisions were not checked" line and no live collision switch.
    const tl = render(<MotionTimeline store={store} embedded hasClip />);
    expect(tl.container.querySelector('.mtl-key')).toBeNull();
    expect(tl.container.textContent).not.toMatch(/not checked/i);
    expect((tl.container.querySelector('[data-collide]') as HTMLInputElement | null)).toBeNull();
    expect(tl.container.querySelector('[data-baked]')!.textContent).toMatch(/collision check does not apply/i);
    tl.unmount();

    // Store-level addKey, addKeyAt, and Auto key must all be no-ops and preserve the baked frames.
    store.addKey('M1');
    store.addKeyAt('M1', 0.25);
    store.setAutoKey(true);
    store.keyFromSlider('M1', 45, 0);
    expect(store.study()!.tracks).toEqual([]);
    expect(store.study()!.source).toBe('physics');
    const built = await store.build();
    expect(built).not.toBeNull();
    expect(built!.deltas[1]!.get('partA')!.t[2]).toBe(-50);
    expect(solveSpy).not.toHaveBeenCalled();

    // Ribbon motion-key command respects canKey=false on a baked study.
    const no = () => false;
    const cmds = motionCommands({
      open() {}, hasDocument: () => true, hasDrivers: () => true, hasStudy: () => true,
      canKey: () => store.study()?.source !== 'physics',
      isPlaying: no, isAutoKey: no, toggleAutoKey() {}, findLimits() {}, newStudy() {}, keyAll() {}, togglePlay() {}, exportClip() {},
    } as MotionActions);
    const keyCmd = cmds.find((c) => c.id === 'motion-key')!;
    expect(keyCmd.enabled!()).toBe(false);
  });
});
