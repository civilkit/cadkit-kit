// Test stand-ins for the analysis wasm: a unit plate's tessellation and a runner that answers from a script.
import type { FeaRefusal, FeaResult, FeaSetup, FeaSurface } from './types';
import type { FeaRunner } from './feaRunner';

type V = [number, number, number];
/** A 10 x 10 x 1 box; faces `bottom`, `top`, `left`, `right`, `front`, `back`. */
export function boxSurface(): FeaSurface {
  const p: V[] = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0], [0, 0, 1], [10, 0, 1], [10, 10, 1], [0, 10, 1]];
  const quads: Array<[string, number[]]> = [['bottom', [0, 3, 2, 1]], ['top', [4, 5, 6, 7]], ['front', [0, 1, 5, 4]], ['back', [2, 3, 7, 6]], ['left', [0, 4, 7, 3]], ['right', [1, 2, 6, 5]]];
  const positions: number[] = [], triFace: number[] = [];
  quads.forEach(([, q], f) => { for (const tri of [[q[0]!, q[1]!, q[2]!], [q[0]!, q[2]!, q[3]!]]) { for (const i of tri) positions.push(...p[i]!); triFace.push(f); } });
  return { faces: quads.map((q) => q[0]), positions, triFace, failed: [], volume: 100 };
}

export function fakeResult(o: Partial<FeaResult> = {}): FeaResult {
  const nodes: V[] = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [5, 0, 0], [5, 5, 0], [0, 5, 0]];
  const peak = (value: number, faces: string[]) => ({ value, node: 1, position: nodes[1]!, faces });
  return {
    ok: true, nodes, boundaryFaces: [{ face: 'top', nodes: [0, 1, 2, 3, 4, 5] }],
    displacements: nodes.map((_, i): V => [0, 0, i / 1000]), vonMises: [0, 100, 20, 50, 60, 10], stress: [], reactions: [], appliedForce: [0, 0, -100],
    maxVonMises: peak(100, ['top']), maxDisplacement: peak(0.005, ['top']), yieldSafetyFactor: 2.5,
    report: { nodes: 6, elements: 1, minQuality: 1, volume: 100, residual: 0 }, warnings: [], notChecked: [], ...o,
  };
}

export const fakeRefusal = (code: string, faces: string[] = []): FeaRefusal => ({ ok: false, error: { code, message: 'engine says ' + code, faces } });

/** Answers each run with the next of `answers` (the last one repeats); `calls` records what was asked. */
export function fakeRunner(...answers: Array<FeaResult | FeaRefusal>) {
  const calls: FeaSetup[] = [];
  let cancelled = 0;
  const runner: FeaRunner = { run: async (_s, setup) => { calls.push(setup); return answers[Math.min(calls.length, answers.length) - 1] ?? fakeResult(); }, cancel: () => { cancelled++; } };
  return { runner, calls, cancelled: () => cancelled };
}
