// A stand-in for the pull solver (@kit/live-pull): finds the numbers that move a flat face by nudging each one and building the part.
// Slow and simple. It is used only where the solver is not available, and in tests of the drag itself.
import type { ReplyBody } from './mesh';
import type { LiveKernel, PartJson, PlanResult, PullNumber, PullPlan } from './types';

const FIELDS = ['depth', 'depth2', 'thickness', 'distance', 'offset', 'length', 'height', 'width', 'radius', 'diameter'];
interface Candidate { key: string; feature: string; field: string; name: string; from: number; set(p: PartJson, v: number): void }

export function planeOf(body: ReplyBody, face: string): { n: number[]; o: number } | null {
  const i = body.faces.findIndex((f) => f.id === face), f = body.faces[i];
  if (!f?.planar || !f.normal) return null;
  const data = (v: unknown) => ('data' in (v as object) ? (v as { data: ArrayLike<number> }).data : v as ArrayLike<number>);
  const tf = data(body.mesh.triFace), p = data(body.mesh.positions);
  for (let t = 0; t < tf.length; t++) if (tf[t] === i) return { n: f.normal, o: f.normal[0] * p[t * 9] + f.normal[1] * p[t * 9 + 1] + f.normal[2] * p[t * 9 + 2] };
  return null;
}

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function candidates(part: PartJson): Candidate[] {
  const out: Candidate[] = [];
  (part.variables ?? []).forEach((v, i) => { const n = Number(v.expr); if (Number.isFinite(n) && n) out.push({ key: `var.${v.name}`, feature: '', field: v.name, name: title(v.name), from: n, set: (p, x) => { p.variables![i].expr = String(x); } }); });
  part.features.forEach((f, i) => {
    for (const k of FIELDS) if (typeof f[k] === 'number' && f[k]) out.push({ key: `${f.id}.${k}`, feature: f.id, field: k, name: `${title(k)} of ${f.name ?? f.type}`, from: f[k] as number, set: (p, x) => { p.features[i][k] = x; } });
    if (f.type !== 'sketch') return;
    const cs = (f.constraints ?? []) as Array<{ id: string; type: string; value?: number; expr?: string }>;
    cs.forEach((c, j) => { if (typeof c.value === 'number' && c.value && !c.expr) out.push({ key: `${f.id}.${c.id}`, feature: f.id, field: c.id, name: `${c.type === 'hdist' ? 'Width' : c.type === 'vdist' ? 'Height' : 'Size'} in ${f.name ?? 'sketch'}`, from: c.value, set: (p, x) => { (p.features[i].constraints as Array<{ value: number }>)[j].value = x; } }); });
    if (cs.some((c) => typeof c.value === 'number')) return;
    const pts = (f.points ?? []) as Array<{ x: number; y: number }>;
    for (const ax of ['x', 'y'] as const) {
      const vals = [...new Set(pts.map((q) => +q[ax].toFixed(6)))].sort((a, b) => a - b);
      if (vals.length < 2 || vals.length > 8) continue;
      for (const v of vals) {
        const lowSide = v === vals[0], far = lowSide ? vals[vals.length - 1] : vals[0];
        out.push({ key: `${f.id}.${ax}@${v}`, feature: f.id, field: `${ax}@${v}`, name: `${ax === 'x' ? 'Width' : 'Height'} of ${f.name ?? 'sketch'}`, from: Math.abs(v - far),
          set: (p, x) => { const to = far + (lowSide ? -x : x); for (const q of p.features[i].points as Array<{ x: number; y: number }>) if (Math.abs(q[ax] - v) < 1e-6) q[ax] = to; } });
      }
    }
  });
  return out;
}

/** Which numbers move `face`, best first (the one that disturbs the fewest other faces). */
export async function probePull(part: PartJson, face: string, body: ReplyBody, kernels: LiveKernel[]): Promise<PlanResult> {
  const at = planeOf(body, face);
  if (!at) return { movable: false, reason: 'This face is not flat. Only flat faces can be pulled for now.' };
  const cs = candidates(part), found: Array<{ plan: PullPlan; moved: number }> = [];
  let next = 0;
  const doc = (c: Candidate, v: number) => { const p = structuredClone(part); c.set(p, v); return p; };
  await Promise.all(kernels.map(async (k) => {
    while (next < cs.length) {
      const c = cs[next++], step = Math.max(0.05, Math.abs(c.from) * 0.01);
      const r = await k.request({ type: 'regen', tag: 'probe', part: doc(c, c.from + step) });
      const res = r.ok ? (r.result as { body?: ReplyBody; errors?: unknown[] }) : null;
      if (!res?.body || res.errors?.length) continue;
      const to = planeOf(res.body, face);
      if (!to || to.n[0] * at.n[0] + to.n[1] * at.n[1] + to.n[2] * at.n[2] < 1 - 1e-6) continue;
      const rate = (to.o - at.o) / step;
      if (Math.abs(rate) < 0.05) continue;
      const moved = body.faces.filter((f) => { const a = planeOf(body, f.id), b = planeOf(res.body!, f.id); return a && b && Math.abs(a.o - b.o) > 1e-6; }).length;
      const slope = Math.abs(Math.abs(rate) - 1) < 1e-3 ? Math.sign(rate) : rate;
      const num: PullNumber = { feature: c.feature, field: c.field, name: c.name, from: c.from, unit: 'mm', at: (d) => c.from + d / slope };
      const down = c.from * 0.95 * Math.abs(slope), range: [number, number] = slope > 0 ? [-down, c.from * 4 * slope] : [c.from * 4 * slope, down];
      found.push({ moved, plan: { id: c.key, label: c.name, numbers: [num], range, docAt: (d) => (d === 0 ? part : doc(c, num.at(d))), sideEffects: moved > 1 ? [`${moved - 1} other flat faces move too`] : [] } });
    }
  }));
  found.sort((a, b) => a.moved - b.moved);
  return found.length ? { movable: true, plans: found.map((f) => f.plan) } : { movable: false, reason: 'No number in the history moves this face.' };
}
