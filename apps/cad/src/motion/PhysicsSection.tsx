// Lazy-loaded Rapier3D rigid-body simulation controls inside the Motion panel.
// Zero Rapier bytes are fetched until the user clicks Play.
// Part density, friction, and restitution come from CivilKit's material catalogue and save into doc.motion.physics.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Button, ButtonRow, CheckField, EditorSection, FieldRow, Note, NumField } from '@kit/ui';
import { Segmented } from '../FeatureOptions';
import { FPS, MAX_FRAMES, type BodyMeshMap, type Rigid } from '@kit/motion';
import type { PhysicsBodyMesh, PhysicsWorldHandle } from '@kit/physics';
import { t } from '../i18n';
import { DynamicsSection } from './DynamicsSection';
import { gearCouplingsForPhysics, mateFaceNamesForPhysics, matesToPhysicsJoints, type GearCoupling } from './physicsMates';
import { resolvePartPhysics, type PhysicsDocSettings, type PhysicsPartSettings } from './physicsSettings';
import type { MotionStore } from './store';
import { useSig } from './useStore';

type SimState = 'idle' | 'loading' | 'running' | 'paused' | 'done' | 'error';

function normalizeMeshes(raw: BodyMeshMap | null): Map<string, PhysicsBodyMesh> {
  const out = new Map<string, PhysicsBodyMesh>();
  if (!raw) return out;
  if (raw instanceof Map) {
    for (const [id, mesh] of raw.entries()) out.set(id, mesh);
  } else if (Array.isArray(raw)) {
    for (const item of raw) out.set(item.id, item);
  } else {
    for (const [id, mesh] of Object.entries(raw)) out.set(id, mesh);
  }
  return out;
}

const gravityFor = (up: 'y' | 'z', on: boolean): [number, number, number] => (!on ? [0, 0, 0] : up === 'y' ? [0, -9.81, 0] : [0, 0, -9.81]);

function lowestMm(meshes: Iterable<{ positions: Float32Array | number[] }>, up: 'y' | 'z'): number {
  let minZ = Infinity;
  for (const m of meshes) {
    const p = m.positions;
    for (let i = up === 'y' ? 1 : 2; i < p.length; i += 3) {
      const z = p[i]!;
      if (Number.isFinite(z) && z < minZ) minZ = z;
    }
  }
  return Number.isFinite(minZ) ? minZ : 0;
}

function clonePoses(poses: ReadonlyMap<string, Rigid>): Map<string, Rigid> {
  const out = new Map<string, Rigid>();
  for (const [id, p] of poses) {
    out.set(id, { r: [...p.r], t: [...p.t], ...(p.n ? { n: [...p.n] } : {}) });
  }
  return out;
}

export function PhysicsSection({ store }: { store: MotionStore }): JSX.Element {
  const [simState, setSimState] = useState<SimState>('idle');
  const [bakedInfo, setBakedInfo] = useState<{ name: string; frames: number; sec: number } | null>(null);
  const [recordedCount, setRecordedCount] = useState(0);
  const [mode, setMode] = useState<'approximate' | 'accurate'>('approximate');

  const saved = useSig<PhysicsDocSettings>(() => store.physicsSettings());
  const partIds = useSig<string[]>(() => {
    const meshes = normalizeMeshes(store.bodyMeshesNow());
    if (meshes.size > 0) return Array.from(meshes.keys());
    return store.parts();
  });

  const defaultFixedSet = new Set(store.fixedParts());
  const gravityOn = saved.gravity ?? true;
  const groundOn = saved.ground ?? false;
  const useMates = saved.useMates ?? true;
  const slowMo = saved.slowMo ?? false;
  const motorRpm = saved.motorRpm ?? 0;

  const worldRef = useRef<PhysicsWorldHandle | null>(null);
  const primaryJointRef = useRef<string | null>(null);
  const gearCouplingsRef = useRef<GearCoupling[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);
  const motorRpmRef = useRef<number>(motorRpm);
  const slowMoRef = useRef<boolean>(slowMo);
  const recordedFramesRef = useRef<Array<Map<string, Rigid>>>([]);
  const recordedDurationRef = useRef<number>(0);
  const sampleAccumRef = useRef<number>(0);

  motorRpmRef.current = motorRpm;
  slowMoRef.current = slowMo;

  const updateSettings = (patch: Partial<PhysicsDocSettings>, step = true) => {
    store.savePhysicsSettings({ ...store.physicsSettings(), ...patch }, step);
  };

  const updatePart = (id: string, patch: Partial<PhysicsPartSettings>, step = true) => {
    const cur = store.physicsSettings();
    const parts = { ...(cur.parts ?? {}), [id]: { ...(cur.parts?.[id] ?? {}), ...patch } };
    store.savePhysicsSettings({ ...cur, parts }, step);
  };

  const applyMotor = (world: PhysicsWorldHandle | null, rpm: number) => {
    motorRpmRef.current = rpm;
    if (!world || !primaryJointRef.current) return;
    const radPerSec = (rpm * 2 * Math.PI) / 60;
    const force = rpm === 0 ? 0 : 40;
    world.setMotorVelocity(primaryJointRef.current, radPerSec, force);
    for (const c of gearCouplingsRef.current) {
      if (c.leaderJointId === primaryJointRef.current) {
        world.setMotorVelocity(c.followerJointId, radPerSec * c.ratio, force);
      } else if (c.followerJointId === primaryJointRef.current) {
        world.setMotorVelocity(c.leaderJointId, radPerSec / c.ratio, force);
      }
    }
  };

  const stopLoop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const teardown = (restorePose: boolean) => {
    stopLoop();
    if (worldRef.current) {
      if (restorePose) {
        worldRef.current.reset();
        store.set(worldRef.current.poses());
      }
      worldRef.current.dispose();
      worldRef.current = null;
    }
    if (restorePose) store.set(null);
  };

  useEffect(() => () => teardown(true), []);

  const startLoop = (world: PhysicsWorldHandle) => {
    stopLoop();
    lastTsRef.current = performance.now();
    let settledSec = 0;
    let elapsedSec = 0;
    const sampleDt = 1 / FPS;
    const tick = (now: number) => {
      const realDt = Math.max(0, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;
      const simDt = Math.min(realDt, 1 / 20) * (slowMoRef.current ? 0.25 : 1.0);
      elapsedSec += realDt;
      world.step(realDt);
      const poses = world.poses();
      store.set(poses);

      // Record frames at study FPS (30 Hz) up to MAX_FRAMES so the run can be baked into a Motion Study
      if (recordedFramesRef.current.length < MAX_FRAMES) {
        sampleAccumRef.current += simDt;
        recordedDurationRef.current += simDt;
        if (sampleAccumRef.current >= sampleDt) {
          sampleAccumRef.current -= sampleDt;
          recordedFramesRef.current.push(clonePoses(poses));
          setRecordedCount(recordedFramesRef.current.length);
        }
      }

      if (elapsedSec > 0.5 && motorRpmRef.current === 0 && world.isSettled?.()) {
        settledSec += realDt;
        if (settledSec >= 0.6) {
          stopLoop();
          setSimState('done');
          return;
        }
      } else {
        settledSec = 0;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handlePlay = async () => {
    setBakedInfo(null);
    if (simState === 'paused' && worldRef.current && !worldRef.current.isSettled?.()) {
      setSimState('running');
      startLoop(worldRef.current);
      return;
    }
    if (simState === 'done' || (simState === 'paused' && worldRef.current?.isSettled?.())) {
      teardown(true);
    }
    const meshes = normalizeMeshes(store.bodyMeshesNow());
    if (meshes.size === 0) return;

    teardown(false);
    setSimState('loading');
    try {
      // Dynamic import keeps @kit/physics + Rapier3D WASM out of the initial bundle
      const { createPhysicsWorld } = await import('@kit/physics');
      const curSettings = store.physicsSettings();
      const up = store.upAxis();
      const floor = (curSettings.ground ?? false) ? lowestMm(meshes.values(), up) - 1 : null;
      const feats = store.features();
      const hasMates = (curSettings.useMates ?? true) && feats.some((f) => f.type === 'mate' && f.suppressed !== true);
      const world = await createPhysicsWorld({
        gravity: gravityFor(up, curSettings.gravity ?? true),
        ...(up === 'y' ? { groundYMm: floor } : { groundZMm: floor }),
        disableInternalCollisions: hasMates,
      });
      const docMat = store.docMaterial();
      for (const [id, mesh] of meshes.entries()) {
        const resolved = resolvePartPhysics(
          store.materialOf(id),
          docMat,
          curSettings.parts?.[id],
          defaultFixedSet.has(id),
        );
        // Elastic impact squish is drawn along Z only; enable for high-restitution rubber-like parts in Z-up
        const softness = resolved.fixed || up === 'y' ? 0 : resolved.restitution >= 0.6 ? 0.34 : 0;
        world.addBody({
          id,
          mesh,
          kind: resolved.fixed ? 'fixed' : 'dynamic',
          density: resolved.density,
          friction: resolved.friction,
          restitution: resolved.restitution,
          linearDamping: 0.02,
          softness,
          ...(resolved.concave !== undefined ? { concave: resolved.concave } : {}),
        });
      }
      primaryJointRef.current = null;
      gearCouplingsRef.current = [];
      if (hasMates) {
        const comps = store.components();
        const faceNames = mateFaceNamesForPhysics(feats);
        const faceGeo = faceNames.length > 0 ? await store.measureFaces(faceNames) : {};
        const joints = matesToPhysicsJoints(feats, comps, {
          faceGeo,
          bodyIds: new Set(meshes.keys()),
        });
        for (const j of joints) {
          world.addJoint(j);
        }
        const firstRev = joints.find((j) => j.kind === 'revolute');
        primaryJointRef.current = firstRev?.id ?? null;
        gearCouplingsRef.current = gearCouplingsForPhysics(feats, joints);
        if (motorRpm !== 0) applyMotor(world, motorRpm);
      }
      world.setTimeScale?.(slowMoRef.current ? 0.25 : 1.0);
      worldRef.current = world;
      // Seed frame 0 at t=0 for baking
      recordedFramesRef.current = [clonePoses(world.poses())];
      recordedDurationRef.current = 0;
      sampleAccumRef.current = 0;
      setRecordedCount(1);
      setSimState('running');
      startLoop(world);
    } catch {
      teardown(true);
      setSimState('error');
    }
  };

  const handlePause = () => {
    stopLoop();
    if (worldRef.current) setSimState('paused');
  };

  const handleReset = () => {
    teardown(true);
    recordedFramesRef.current = [];
    recordedDurationRef.current = 0;
    sampleAccumRef.current = 0;
    setRecordedCount(0);
    setSimState('idle');
  };

  const handleBake = () => {
    const frames = recordedFramesRef.current;
    if (frames.length < 2) return;
    stopLoop();
    if (worldRef.current) {
      worldRef.current.dispose();
      worldRef.current = null;
    }
    setSimState('idle');
    const dur = Math.max(0.1, recordedDurationRef.current || (frames.length - 1) / FPS);
    const study = store.bakePhysicsStudy('', dur, frames);
    if (study) {
      setBakedInfo({ name: study.name, frames: frames.length, sec: +study.duration.toFixed(2) });
    }
  };

  const locked = simState === 'running' || simState === 'paused';
  const summary =
    simState === 'running'
      ? t('motion.physics.statusRunning')
      : simState === 'paused'
        ? t('motion.physics.statusPaused')
        : undefined;

  return (
    <EditorSection id="motion.physics" title={t('motion.physics.title')} help={t(mode === 'accurate' ? 'motion.dynamics.help' : 'motion.physics.help')} summary={summary}>
      <div aria-label={t('motion.physics.title')} data-testid="physics-section">
        {store.hasDynamics() ? (
          <Segmented<'approximate' | 'accurate'>
            name="physics.mode" label={t('motion.dynamics.mode')} value={mode} choices={['approximate', 'accurate']} text={(c) => t(`motion.dynamics.mode.${c}`)}
            onChange={(v) => { handleReset(); setMode(v); }}
          />
        ) : null}
        {mode === 'accurate' ? <DynamicsSection store={store} /> : <>
        <ButtonRow>
          {simState === 'running' ? (
            <Button kind="primary" data-testid="physics-pause" onClick={handlePause}>{t('motion.physics.pause')}</Button>
          ) : (
            <Button kind="primary" data-testid="physics-play" disabled={simState === 'loading' || partIds.length === 0} onClick={() => void handlePlay()}>
              {simState === 'loading' ? t('motion.physics.loading') : t('motion.physics.play')}
            </Button>
          )}
          <Button kind="ghost" data-testid="physics-reset" disabled={simState === 'idle'} onClick={handleReset}>
            {t('motion.physics.reset')}
          </Button>
          <Button data-testid="physics-bake" disabled={recordedCount < 2} onClick={handleBake}>
            {t('motion.physics.bake')}
          </Button>
        </ButtonRow>

        {bakedInfo ? (
          <Note id="physics-baked">
            {t('motion.physics.bakedNote', { frames: bakedInfo.frames, sec: bakedInfo.sec, name: bakedInfo.name })}
          </Note>
        ) : null}

        <CheckField
          name="physics.gravity"
          label={t('motion.physics.gravity')}
          value={gravityOn}
          onChange={(v) => {
            updateSettings({ gravity: v });
            worldRef.current?.setGravity(gravityFor(store.upAxis(), v));
          }}
        />
        <CheckField
          name="physics.ground"
          label={t('motion.physics.ground')}
          value={groundOn}
          disabled={locked}
          onChange={(v) => updateSettings({ ground: v })}
        />
        <CheckField
          name="physics.mates"
          label={t('motion.physics.useMates')}
          value={useMates}
          disabled={locked}
          onChange={(v) => updateSettings({ useMates: v, ...(!v ? { ground: true } : {}) })}
        />
        <CheckField
          name="physics.slowMo"
          label={t('motion.physics.slowMo')}
          value={slowMo}
          onChange={(v) => {
            updateSettings({ slowMo: v }, false);
            worldRef.current?.setTimeScale?.(v ? 0.25 : 1.0);
          }}
        />

        {useMates ? (
          <FieldRow name="physics.motorRpm" label={t('motion.physics.motorRpm')} wide>
            <div class="asm-slider">
              <input
                type="range"
                min={-120}
                max={120}
                step={5}
                value={motorRpm}
                data-testid="physics-motor-rpm"
                aria-label={t('motion.physics.motorRpm')}
                onInput={(ev) => {
                  const v = parseFloat((ev.target as HTMLInputElement).value) || 0;
                  updateSettings({ motorRpm: v }, false);
                  applyMotor(worldRef.current, v);
                }}
              />
              <span class="motion-driver-val">{motorRpm}</span>
            </div>
          </FieldRow>
        ) : null}

        {partIds.length === 0 ? (
          <Note>{t('motion.physics.noBodies')}</Note>
        ) : (
          <div class="motion-driver">
            <div class="motion-driver-head"><span class="motion-driver-name">{t('motion.physics.fixedBodies')}</span></div>
            <div class="asm-members" role="group" aria-label={t('motion.physics.fixedBodies')}>
              {partIds.map((id) => {
                const matName = store.materialOf(id) ?? store.docMaterial();
                const resolved = resolvePartPhysics(matName, store.docMaterial(), saved.parts?.[id], defaultFixedSet.has(id));
                return (
                  <div key={id} data-testid={`physics-part-${id}`}>
                    <CheckField
                      name={`physics.fixed.${id}`}
                      label={`${store.nameOf(id)} (${t('motion.physics.fixed')})`}
                      sub={matName ?? undefined}
                      value={resolved.fixed}
                      onChange={(isNowFixed) => {
                        updatePart(id, { fixed: isNowFixed });
                        worldRef.current?.setBodyKind(id, isNowFixed ? 'fixed' : 'dynamic');
                      }}
                    />
                    {!resolved.fixed ? (
                      <>
                        <NumField
                          name={`physics.density.${id}`}
                          label={t('motion.physics.density')}
                          value={resolved.density}
                          unit="kg/m³"
                          plain
                          min={1}
                          max={50000}
                          disabled={locked}
                          onChange={(v) => {
                            const n = typeof v === 'number' ? v : parseFloat(v);
                            if (Number.isFinite(n) && n > 0) updatePart(id, { density: n });
                          }}
                        />
                        <NumField
                          name={`physics.friction.${id}`}
                          label={t('motion.physics.friction')}
                          value={+resolved.friction.toFixed(2)}
                          plain
                          min={0}
                          max={2}
                          disabled={locked}
                          onChange={(v) => {
                            const n = typeof v === 'number' ? v : parseFloat(v);
                            if (Number.isFinite(n) && n >= 0) updatePart(id, { friction: n });
                          }}
                        />
                        <NumField
                          name={`physics.bounce.${id}`}
                          label={t('motion.physics.bounce')}
                          value={+resolved.restitution.toFixed(2)}
                          plain
                          min={0}
                          max={1}
                          disabled={locked}
                          onChange={(v) => {
                            const n = typeof v === 'number' ? v : parseFloat(v);
                            if (Number.isFinite(n) && n >= 0) updatePart(id, { restitution: n });
                          }}
                        />
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {simState === 'error' ? <div class="fedit-note" role="alert">{t('motion.physics.statusError')}</div> : null}
        </>}
      </div>
    </EditorSection>
  );
}
