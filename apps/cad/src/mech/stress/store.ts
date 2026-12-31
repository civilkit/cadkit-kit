// The stress check of one part of the suspension: its faces from the kernel, the forces on its body from the mechanism, the stress solver's answer
// drawn as colours over the view. Display only.
import { signal } from '@preact/signals-core';
import type { Role, Setup, V3 } from '../suspension';
import { MATERIALS, restLoad, stressRequest, weld, type PointLoad, type StressRequest, type TriMesh } from './request';
import { stressSurface, type ColouredMesh, type SolvedNodes } from './surface';

/** The mechanism's bodies by number (suspension.ts): the roles whose parts carry forces. */
export const STRESS_ROLES: readonly Role[] = ['upright', 'lowerArm', 'upperArm'];
export interface LoadedFrame { bodies: Array<{ pos: number[]; rot: number[] }>; forces: Array<PointLoad & { body: number }> }
export type Answer = ({ ok: true; maxVonMises: { value: number }; maxDisplacement: { value: number }; yieldSafetyFactor?: number } & SolvedNodes) | { ok: false; error: { code: string; message: string } };
export interface StressDeps {
  mesh(): Promise<TriMesh | null>;
  componentOf(face: string): string | undefined;
  /** Where the bodies are now and the forces holding them there; null when the linkage cannot be held. */
  solveStatics(setup: Setup): Promise<LoadedFrame | null>;
  analyse(r: StressRequest): Promise<Answer>;
  show(m: ColouredMesh | null): void;
}
export type StressProblem = 'notSolid' | 'noForces' | 'failed';
export interface StressResult { part: string; peak: number; deflection: number; safety: number | null }

const NOT_SOLID = new Set(['open_surface', 'non_manifold', 'bad_orientation', 'self_intersection', 'degenerate_triangle', 'boundary_not_recovered', 'unknown_face']);

export function createStressStore() {
  const material = signal<keyof typeof MATERIALS>('steel');
  const busy = signal(false);
  const result = signal<StressResult | null>(null);
  const problem = signal<StressProblem | null>(null);
  let deps: StressDeps | null = null, seq = 0;

  function clear(): void { seq++; busy.value = false; result.value = null; problem.value = null; deps?.show(null); }

  async function run(setup: Setup, part: string): Promise<void> {
    if (!deps) return;
    clear();
    const mine = seq, fail = (p: StressProblem) => { if (mine === seq) { busy.value = false; problem.value = p; } };
    const body = STRESS_ROLES.findIndex((r) => setup.bind[r]?.includes(part));
    if (body < 0) return fail('noForces');
    busy.value = true;
    try {
      const [mesh, frame] = [await deps.mesh(), await deps.solveStatics(setup)];
      if (mine !== seq) return;
      const origin = [setup.corner.wheelCentre, setup.corner.lowerFront, setup.corner.upperFront][body] as V3;
      const loads = (frame?.forces ?? []).filter((f) => f.body === body).map((f) => restLoad(f, frame!.bodies[body]!, origin));
      if (!mesh || !loads.length) return fail('noForces');
      const solid = weld(mesh, (face) => deps!.componentOf(face) === part);
      if (!solid.triangles.length) return fail('notSolid');
      const answer = await deps.analyse(stressRequest(solid, loads, MATERIALS[material.peek()]));
      if (mine !== seq) return;
      if (!answer.ok) return fail(NOT_SOLID.has(answer.error.code) ? 'notSolid' : 'failed');
      busy.value = false;
      result.value = { part, peak: answer.maxVonMises.value, deflection: answer.maxDisplacement.value, safety: answer.yieldSafetyFactor ?? null };
      deps.show(stressSurface(answer));
    } catch {
      fail('failed');
    }
  }

  return { material, busy, result, problem, run, clear, attach(d: StressDeps): void { deps = d; } };
}
export type StressStore = ReturnType<typeof createStressStore>;
