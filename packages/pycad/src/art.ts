// An articulated Python CAD program becomes an assembly: one part per group, the parts placed at rest, a hinge mate for every revolute joint
// (a tiny marker pin in each of the two parts carries it) and Motion studies stored in the document.
import { Builder, isGroup, solidFrame, type Group, type Solid } from './builder';
import { C, Frame, Skip } from './geom';
import type { Report } from './interpret';

export interface JointRec { name: string; child: Solid | Group; frame: Frame; kind: string; axis: string; range: [number, number] | null }
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Place = { o: number[]; x: number[]; y: number[]; z: number[] };
type Colors = Record<string, { color: string; finish?: string }>;

export interface AssemblyCtx {
  name: string;
  asm: { name: string; items: Array<Solid | Group> };
  joints: JointRec[];
  vars: Array<{ name: string; expr: string }>;
  report: Report;
  emitPart: (bld: Builder, members: Array<Solid | Group>) => Colors;
}

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const r9 = (v: number): number => Math.round(v * 1e9) / 1e9;
const placeOf = (f: Frame): Place => ({ o: f.o.map((c) => r6(c.v)), x: f.x.map(r9), y: f.y.map(r9), z: f.z.map(r9) });
const dot3 = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: number[]): number[] => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const cross3 = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const toLocal = (pl: Place, p: number[]): number[] => { const d = [p[0] - pl.o[0], p[1] - pl.o[1], p[2] - pl.o[2]]; return [dot3(pl.x, d), dot3(pl.y, d), dot3(pl.z, d)]; };
const dirLocal = (pl: Place, v: number[]): number[] => [dot3(pl.x, v), dot3(pl.y, v), dot3(pl.z, v)];
function perp(a0: number[]): [number[], number[]] {
  const a = unit(a0);
  const t = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = unit(cross3(t, a));
  return [x, cross3(a, x)];
}
const nextIds = (part: Json, k: number): string[] => {
  const nums = (part.features as Json[]).map((f) => /^F(\d+)$/.exec(f.id)).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1]));
  const base = nums.length ? Math.max(...nums) : 0;
  return Array.from({ length: k }, (_, i) => `F${base + i + 1}`);
};

function addPin(part: Json, start: number[], axis: number[]): string {
  const [x, y] = perp(axis);
  const [pid, sid, eid] = nextIds(part, 3);
  part.features.push(
    { type: 'plane', id: pid, mode: 'frame', origin: start.map(r6), xDir: x.map(r9), yDir: y.map(r9), visible: false },
    { type: 'sketch', id: sid, plane: { kind: 'feature', id: pid }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r: 1 }], constraints: [] },
    { type: 'extrude', id: eid, name: 'joint pin', op: 'newBody', sketch: sid, end: 'blind', depth: 1 },
  );
  part.seq = Number(eid.slice(1)) + 1;
  return eid;
}

export function buildAssembly(ctx: AssemblyCtx): Record<string, unknown> {
  const { report } = ctx;
  const tops: Group[] = ctx.asm.items.map((it) => (isGroup(it) ? it : { kind: 'group', name: it.name || 'part', members: [it], tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: new Frame([0, 0, 0]) }));
  const compOf = new Map<unknown, string>();
  const comps: Json[] = [];
  const bodyNames: Record<string, string> = {};
  const faceApp: Record<string, Json> = {};
  const used = new Map<string, number>();
  const labels = new Map<string, string>();
  const childObjs = new Set<unknown>(ctx.joints.map((j) => j.child));
  tops.forEach((g, i) => {
    const fid = `F${i + 1}`;
    const n = (used.get(g.name) ?? 0) + 1; used.set(g.name, n);
    const label = n === 1 ? g.name : `${g.name}_${n}`;
    const bld = new Builder(1000 * (i + 1));
    let colors: Colors = {};
    try { colors = ctx.emitPart(bld, g.members); } catch (e) { if (e instanceof Skip) { report.skipped.push(`${label}: ${e.message}`); return; } throw e; }
    if (!bld.feats.some((f) => f.type === 'extrude' || f.type === 'revolve' || f.type === 'sphere')) { report.skipped.push(`${label}: nothing could be built for this part`); return; }
    const part: Json = { format: 'ck-part', version: 1, name: label, upAxis: 'z', material: 'steel', rollback: null, counters: {}, variables: ctx.vars, features: bld.feats, seq: bld.n + 1001 * (i + 1) };
    part.seq = 1000 * (i + 1) + bld.n + 1;
    compOf.set(g, fid);
    const stack: Array<Solid | Group> = [g];
    while (stack.length) { const x = stack.pop()!; if (isGroup(x)) { for (const m of x.members) { if (!compOf.has(m)) compOf.set(m, fid); stack.push(m); } } }
    for (const [k, nm] of Object.entries(bld.names)) bodyNames[k] = `${label} / ${nm}`;
    Object.assign(faceApp, colors);
    labels.set(fid, label);
    comps.push({ type: 'insertPart', id: fid, name: label, part, place: placeOf(solidFrame(g)), fixed: !childObjs.has(g) && !ctx.joints.some((j) => compOf.get(j.child) === fid) });
    report.built.push(`part ${label}`);
  });
  // a component is fixed when no joint moves it
  const movers = new Set(ctx.joints.map((j) => compOf.get(j.child)).filter(Boolean));
  for (const c of comps) c.fixed = !movers.has(c.id);

  // ---- live joints -----------------------------------------------------------------------------------------------------------------------
  const byId = new Map<string, Json>(comps.map((c) => [c.id as string, c]));
  const resolved = ctx.joints.map((j) => ({ j, child: compOf.get(j.child), parent: compOf.get(j.frame.part) }));
  const depth = (r: (typeof resolved)[number]): number => { let k = 0, cur = r; for (let g = 0; g < 50; g++) { const up = resolved.find((x) => x.child === cur.parent); if (!up) break; cur = up; k += 1; } return k; };
  const ordered = [...resolved].sort((a, b) => depth(a) - depth(b));
  const mates: Json[] = [], drivers: Json[] = [];
  const base = Math.max(100, comps.length);
  let n = 0;
  const live: Array<{ name: string; mate: string; parent: string; child: string; lo: number; hi: number }> = [];
  for (const r of ordered) {
    const { j } = r;
    const ch = r.child ? byId.get(r.child) : undefined, pa = r.parent ? byId.get(r.parent) : undefined;
    if (!ch || !pa || r.child === r.parent) { report.notes.push(`joint ${j.name} was not made live: ${!pa ? 'the part it hangs from was not built' : 'the part it moves was not built'}`); continue; }
    if (j.kind !== 'revolute' && j.kind !== 'continuous') { report.notes.push(`joint ${j.name} (${j.kind}) is listed but not driven: only hinge joints move in the Motion timeline so far`); continue; }
    const f = j.frame;
    const sg = j.axis.startsWith('-') ? -1 : 1, ch2 = j.axis.replace(/^[+-]/, '').toLowerCase();
    const av = unit((ch2 === 'normal' ? f.z : ch2 === 'x' ? f.x : ch2 === 'y' ? f.y : f.z).map((c) => sg * c));
    const o = f.o.map((c) => c.v);
    const pe = addPin(pa.part, toLocal(pa.place, [o[0] - av[0], o[1] - av[1], o[2] - av[2]]), dirLocal(pa.place, av));
    const ce = addPin(ch.part, toLocal(ch.place, o), dirLocal(ch.place, av));
    bodyNames[pe] = `${labels.get(pa.id)} / joint pin`; bodyNames[ce] = `${labels.get(ch.id)} / joint pin`;
    const mid = `F${base + 1 + 3 * n}`;
    n += 1;
    mates.push({ type: 'mate', id: mid, name: j.name, kind: 'hinge', a: `${ce}.S.e1@${ch.id}.1`, b: `${pe}.S.e1@${pa.id}.1`, a2: `${ce}.C0@${ch.id}.1`, b2: `${pe}.C1@${pa.id}.1` });
    const [lo, hi] = j.kind === 'revolute' && j.range ? j.range : [-180, 180];
    drivers.push({ mate: mid, min: lo, max: hi, value: 0 });
    live.push({ name: j.name, mate: mid, parent: pa.id, child: ch.id, lo, hi });
    report.built.push(`hinge ${j.name} (${r6(lo)} to ${r6(hi)} degrees)`);
  }
  const duration = 6;
  const tracks = (list: typeof live): Json[] => list.map((d) => (Math.abs(d.hi - d.lo) >= 359
    ? { driver: d.mate, keys: [{ t: 0, v: 0 }, { t: duration, v: 180, ease: 'inOut' }] }
    : { driver: d.mate, keys: [{ t: 0, v: 0 }, { t: duration / 2, v: r6(d.lo + (d.hi - d.lo) * 0.6), ease: 'inOut' }, { t: duration, v: 0, ease: 'inOut' }] }));
  const childIds = new Set(live.map((l) => l.child));
  const chained = live.some((l) => childIds.has(l.parent));
  const studies: Json[] = [];
  if (live.length && !chained) studies.push({ id: 's1', name: 'Move all joints', duration, loop: 'pingpong', clearance: 0, tracks: tracks(live) });
  else live.forEach((l, k) => studies.push({ id: `s${k + 1}`, name: l.name.replace(/_/g, ' '), duration, loop: 'pingpong', clearance: 0, tracks: tracks([l]) }));
  if (live.length) report.notes.push('each joint adds a 1 mm "joint pin" body to the two parts it joins: the hinge is mated on the pins');
  if (chained) report.notes.push('joints that hang off each other get one Motion study each; they can be driven together once the kernel solves chained hinges');
  return {
    format: 'ck-part', version: 1, kind: 'assembly', name: ctx.name, upAxis: 'z', rollback: null, counters: {}, variables: ctx.vars,
    features: [...comps, ...mates], seq: comps.length + mates.length + 1, bodyNames, faceAppearance: faceApp,
    motion: { version: 1, drivers, studies },
  };
}
