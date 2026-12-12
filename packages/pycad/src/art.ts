// An articulated Python CAD program becomes an assembly: one part per group, the parts placed at rest, a hinge mate for every revolute joint
// (a tiny marker pin in each of the two parts carries it), a 1-DOF linear rail (coincident + coincident + distance) for every prismatic joint,
// a gear or rack and pinion mate for a joint that follows another (coupled tracks where the kernel has no such mate), and Motion studies
// stored in the document.
import { Builder, type LookJson, isGroup, solidFrame, type Group, type Solid } from './builder';
import { C, Frame, Skip } from './geom';
import type { Report } from './interpret';

export interface JointRec {
  name: string;
  child: Solid | Group;
  frame: Frame;
  /** the frame in the part it was read on, as that part stood when the joint was made (the joint follows the part when it is moved later) */
  rel?: Frame;
  /** why the joint is left fixed inside its part on purpose (set by the importer): said in the note instead of "it joins a part to itself" */
  held?: string;
  kind: string;
  axis: string;
  range: [number, number] | null;
  /** the joint this one follows (by name, or by the part that joint moves) and the factor: this value = ratio x that joint's */
  follows?: string | Solid | Group;
  ratio?: number;
  /** the value pose() gave the joint */
  initialValue?: number;
}
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Place = { o: number[]; x: number[]; y: number[]; z: number[] };
type Colors = Record<string, LookJson>;

export interface AssemblyCtx {
  name: string;
  asm: { name: string; items: Array<Solid | Group> };
  joints: JointRec[];
  vars: Array<{ name: string; expr: string }>;
  report: Report;
  emitPart: (bld: Builder, members: Array<Solid | Group>, label: string) => Colors;
}

const r6 = (v: number): number => { const n = Math.round(v * 1e6) / 1e6; return n === 0 ? 0 : n; };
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

function addPin(part: Json, start: number[], axis: number[], r = 1): string {
  const [x, y] = perp(axis);
  const [pid, sid, eid] = nextIds(part, 3);
  part.features.push(
    { type: 'plane', id: pid, mode: 'frame', origin: start.map(r6), xDir: x.map(r9), yDir: y.map(r9), visible: false },
    { type: 'sketch', id: sid, plane: { kind: 'feature', id: pid }, points: [{ id: 'O', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }], entities: [{ type: 'circle', id: 'e1', c: 'c', r }], constraints: [] },
    { type: 'extrude', id: eid, name: 'joint pin', op: 'newBody', sketch: sid, end: 'blind', depth: 1 },
  );
  part.seq = Number(eid.slice(1)) + 1;
  return eid;
}

/** A 1 mm square rail along `axis` with explicit local (x, y) basis so parent and child rails share identical face orientations for a 1-DOF linear slider. */
function addSliderRail(part: Json, start: number[], xDir: number[], yDir: number[]): string {
  const [pid, sid, eid] = nextIds(part, 3);
  part.features.push(
    { type: 'plane', id: pid, mode: 'frame', origin: start.map(r6), xDir: xDir.map(r9), yDir: yDir.map(r9), visible: false },
    {
      type: 'sketch', id: sid, plane: { kind: 'feature', id: pid },
      points: [{ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 1, y: 0 }, { id: 'p3', x: 1, y: 1 }, { id: 'p4', x: 0, y: 1 }],
      entities: [
        { type: 'line', id: 'e1', p1: 'p1', p2: 'p2' },
        { type: 'line', id: 'e2', p1: 'p2', p2: 'p3' },
        { type: 'line', id: 'e3', p1: 'p3', p2: 'p4' },
        { type: 'line', id: 'e4', p1: 'p4', p2: 'p1' },
      ],
      constraints: [],
    },
    { type: 'extrude', id: eid, name: 'slider rail', op: 'newBody', sketch: sid, end: 'blind', depth: 1 },
  );
  part.seq = Number(eid.slice(1)) + 1;
  return eid;
}

export function buildAssembly(ctx: AssemblyCtx): { part: Record<string, unknown>; /** the line of the program (from 1) that made each body and each part, by feature id */ lines: Record<string, number> } {
  const { report } = ctx;
  const tops: Group[] = ctx.asm.items.map((it) => (isGroup(it) ? it : { kind: 'group', name: it.name || 'part', members: [it], tr: [C(0), C(0), C(0)], rot: [0, 0, 0], base: new Frame([0, 0, 0]), line: it.line }));
  const compOf = new Map<unknown, string>();
  const comps: Json[] = [];
  const bodyNames: Record<string, string> = {};
  const lines: Record<string, number> = {};
  const faceApp: Record<string, Json> = {};
  const bodyApp: Record<string, Json> = {};
  const used = new Map<string, number>();
  const labels = new Map<string, string>();
  const childObjs = new Set<unknown>(ctx.joints.map((j) => j.child));
  tops.forEach((g, i) => {
    const fid = `F${i + 1}`;
    const n = (used.get(g.name) ?? 0) + 1; used.set(g.name, n);
    const label = n === 1 ? g.name : `${g.name}_${n}`;
    const bld = new Builder(1000 * (i + 1));
    let colors: Colors = {};
    try { colors = ctx.emitPart(bld, g.members, label); } catch (e) { if (e instanceof Skip) { report.skipped.push(`${label}: ${e.message}`); return; } throw e; }
    if (!bld.feats.some((f) => f.type === 'extrude' || f.type === 'revolve' || f.type === 'sphere' || f.type === 'loft' || f.type === 'sweep' || f.type === 'importStep' || f.type === 'frame')) { report.skipped.push(`${label}: nothing could be built for this part`); return; }
    const part: Json = { format: 'ck-part', version: 1, name: label, upAxis: 'z', material: 'steel', rollback: null, counters: {}, variables: ctx.vars, features: bld.feats, seq: bld.n + 1001 * (i + 1) };
    part.seq = 1000 * (i + 1) + bld.n + 1;
    compOf.set(g, fid);
    const stack: Array<Solid | Group> = [g];
    while (stack.length) { const x = stack.pop()!; if (isGroup(x)) { for (const m of x.members) { if (!compOf.has(m)) compOf.set(m, fid); stack.push(m); } } }
    for (const [k, nm] of Object.entries(bld.names)) bodyNames[k] = `${label} / ${nm}`;
    Object.assign(faceApp, colors);
    // a body of a component is keyed by its feature and the insert: 'F1015@F1'
    for (const [k, l] of Object.entries(bld.looks)) bodyApp[`${k}@${fid}`] = l;
    Object.assign(lines, bld.lines);
    if (g.line) lines[fid] = g.line;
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
  const mates: Json[] = [];
  const base = Math.max(100, comps.length);
  let mateSeq = 0;
  const nextMateId = (): string => { const id = `F${base + 1 + mateSeq}`; mateSeq += 1; return id; };
  /** a joint that became a mate: `face` is a cylinder of the moving part along the joint's axis (what a coupling is mated on) */
  type Live = { j: JointRec; name: string; mate: string; slide: boolean; parent: string; child: string; lo: number; hi: number; init: number; av: number[]; face: () => string };
  const live: Live[] = [];
  // the program's range goes on the mate as min and max (degrees or mm). The kernel does not hold a hinge or a distance to them yet; the Motion driver's range does
  const limits = (j: JointRec): Json => (j.range && j.kind !== 'continuous' ? { min: r6(Math.min(...j.range)), max: r6(Math.max(...j.range)) } : {});
  for (const r of ordered) {
    const { j } = r;
    const ch = r.child ? byId.get(r.child) : undefined, pa = r.parent ? byId.get(r.parent) : undefined;
    if (!ch || !pa || r.child === r.parent) { report.notes.push(`joint ${j.name} was not made live: ${!pa ? 'the part it hangs from was not built' : !ch ? 'the part it moves was not built' : j.held ?? 'it joins a part to itself'}`); continue; }
    const slide = j.kind === 'prismatic';
    if (!slide && j.kind !== 'revolute' && j.kind !== 'continuous') { report.notes.push(`joint ${j.name} (${j.kind}) is listed but not driven: only revolute, continuous and prismatic joints move in the Motion timeline so far`); continue; }
    const f = j.frame;
    const sg = j.axis.startsWith('-') ? -1 : 1, ch2 = j.axis.replace(/^[+-]/, '').toLowerCase();
    const av = unit((ch2 === 'normal' ? f.z : ch2 === 'x' ? f.x : ch2 === 'y' ? f.y : f.z).map((c) => sg * c));
    const o = f.o.map((c) => c.v);
    const init = j.initialValue ?? 0;
    if (slide) {
      // a slide: a 1 mm rail in each part, two of their sides held together (one freedom left, along the rail), and the distance between their ends as the driver
      const [wx, wy] = perp(av);
      const pe = addSliderRail(pa.part, toLocal(pa.place, [o[0] - av[0], o[1] - av[1], o[2] - av[2]]), dirLocal(pa.place, wx), dirLocal(pa.place, wy));
      const ce = addSliderRail(ch.part, toLocal(ch.place, o), dirLocal(ch.place, wx), dirLocal(ch.place, wy));
      bodyNames[pe] = `${labels.get(pa.id)} / slider rail`; bodyNames[ce] = `${labels.get(ch.id)} / slider rail`;
      const m1 = nextMateId(), m2 = nextMateId(), mid = nextMateId();
      mates.push(
        { type: 'mate', id: m1, name: `${j.name} rail x`, kind: 'coincident', a: `${ce}.S.e4@${ch.id}.1`, b: `${pe}.S.e4@${pa.id}.1`, flip: true },
        { type: 'mate', id: m2, name: `${j.name} rail y`, kind: 'coincident', a: `${ce}.S.e1@${ch.id}.1`, b: `${pe}.S.e1@${pa.id}.1`, flip: true },
        { type: 'mate', id: mid, name: j.name, kind: 'distance', a: `${ce}.C0@${ch.id}.1`, b: `${pe}.C1@${pa.id}.1`, offset: 0, ...limits(j) },
      );
      const [lo, hi] = j.range ?? [-50, 50];
      let rack: string | undefined;
      // the cylinder a rack coupling needs, along the travel: made only when a turning joint is coupled to this slide
      const face = (): string => { if (!rack) { rack = addPin(ch.part, toLocal(ch.place, o), dirLocal(ch.place, av), 0.5); bodyNames[rack] = `${labels.get(ch.id)} / joint pin`; } return `${rack}.S.e1@${ch.id}.1`; };
      live.push({ j, name: j.name, mate: mid, slide, parent: pa.id, child: ch.id, lo, hi, init, av, face });
      report.built.push(`slider ${j.name} (${r6(lo)} to ${r6(hi)} mm)`);
      continue;
    }
    const pe = addPin(pa.part, toLocal(pa.place, [o[0] - av[0], o[1] - av[1], o[2] - av[2]]), dirLocal(pa.place, av));
    const ce = addPin(ch.part, toLocal(ch.place, o), dirLocal(ch.place, av));
    bodyNames[pe] = `${labels.get(pa.id)} / joint pin`; bodyNames[ce] = `${labels.get(ch.id)} / joint pin`;
    const mid = nextMateId();
    mateSeq += 2;   // preserve F101, F104, ... numbering cadence for hinge mates
    mates.push({ type: 'mate', id: mid, name: j.name, kind: 'hinge', a: `${ce}.S.e1@${ch.id}.1`, b: `${pe}.S.e1@${pa.id}.1`, a2: `${ce}.C0@${ch.id}.1`, b2: `${pe}.C1@${pa.id}.1`, ...limits(j) });
    const [lo, hi] = j.kind === 'revolute' && j.range ? j.range : [-180, 180];
    live.push({ j, name: j.name, mate: mid, slide, parent: pa.id, child: ch.id, lo, hi, init, av, face: () => `${ce}.S.e1@${ch.id}.1` });
    report.built.push(`hinge ${j.name} (${r6(lo)} to ${r6(hi)} degrees)`);
  }

  // ---- joints that follow another (this value = ratio x the other joint's) ------------------------------------------------------------------
  // The kernel couples two turning parts with a gear mate and a turning part with a sliding one with a rackPinion mate (the turning part
  // drives): those followers move with their leader whatever drives it. Where the kernel has no such mate (a slide that follows a slide) the
  // follower keeps its own driver, with the leader's range times the ratio, and the Motion studies move the two together.
  const DEG = 180 / Math.PI;
  const findLeader = (f: string | Solid | Group | undefined): Live | undefined => {
    if (f === undefined) return undefined;
    if (typeof f === 'string') return live.find((l) => l.name === f);
    const cid = compOf.get(f);
    return live.find((l) => l.j.child === f || (cid && l.child === cid));
  };
  const followName = (l: Live): string => (typeof l.j.follows === 'string' ? l.j.follows : findLeader(l.j.follows)?.name ?? 'a part without a joint');
  /** the joint at the head of a chain of follows and the factor down to this joint; null when the chain is broken or goes round */
  const rootOf = (l: Live): { root: Live; ratio: number } | null => {
    let cur = l, ratio = 1;
    for (let g = 0; g < 50; g++) {
      if (cur.j.follows === undefined) return { root: cur, ratio };
      const up = findLeader(cur.j.follows);
      if (!up || up === l) return null;
      ratio *= cur.j.ratio ?? 1; cur = up;
    }
    return null;
  };
  const sameWay = (a: Live, b: Live): number => (dot3(a.av, b.av) >= 0 ? 1 : -1);
  const couplings: Json[] = [];
  /** a Motion driver: the joint whose mate it moves, its range and posed value; `of` and `k` when its studies copy another driver's keys times k */
  type Driven = { l: Live; name: string; lo: number; hi: number; init: number; of?: Driven; k?: number };
  const driven: Driven[] = [];
  const coupled = new Set<Live>();
  const drop = (id: string): void => { const i = mates.findIndex((m) => m.id === id); if (i >= 0) mates.splice(i, 1); };
  const gear = (from: Live, to: Live, k: number): string => {
    const id = nextMateId();
    mates.push({ type: 'mate', id, name: `${to.name} follows ${from.name}`, kind: 'gear', a: from.face(), b: to.face(), ratio: r9(1 / Math.abs(k)), flip: k * sameWay(from, to) > 0 });
    return id;
  };
  // (a slide in a rack and pinion loses its distance mate, which would hold it still: the rack and pinion mate takes its name and place)
  const rack = (turn: Live, slide: Live, mmPerDeg: number): string => {
    const id = nextMateId();
    drop(slide.mate);
    mates.push({ type: 'mate', id, name: slide.name, kind: 'rackPinion', a: turn.face(), b: slide.face(), radius: r9(Math.abs(mmPerDeg) * DEG), flip: mmPerDeg < 0 });
    slide.mate = id;
    return id;
  };
  const groups = new Map<Live, Array<{ l: Live; ratio: number }>>();
  const loose: Live[] = [];
  for (const l of live) {
    if (l.j.follows === undefined) continue;
    const up = rootOf(l);
    if (!up || !up.ratio) {
      report.skipped.push(`joint ${l.name} follows ${followName(l)}${!findLeader(l.j.follows) ? ', which is not a joint that was built' : !up ? ' in a circle' : ' with ratio 0'}: ${l.name} is its own ${l.slide ? 'slider' : 'hinge'}, not coupled`);
      loose.push(l);
      continue;
    }
    groups.set(up.root, [...(groups.get(up.root) ?? []), { l, ratio: up.ratio }]);
  }
  const entry = (l: Live, name = l.name): Driven => { const d: Driven = { l, name, lo: l.lo, hi: l.hi, init: l.init }; driven.push(d); return d; };
  const noted: Array<{ l: Live; root: Live; ratio: number; by: string | null }> = [];
  for (const [root, list] of groups) {
    const turning = list.filter((x) => !x.l.slide), sliding = list.filter((x) => x.l.slide);
    // a follower the kernel cannot couple keeps its driver: the leader's range times the ratio unless the program gave it its own, and the leader's keys
    const soft = (x: { l: Live; ratio: number }, head: Driven, k: number): void => {
      const d = entry(x.l);
      d.of = head; d.k = k;
      if (!x.l.j.range) { const e = [root.lo * x.ratio, root.hi * x.ratio].sort((p, q) => p - q); d.lo = r6(e[0]); d.hi = r6(e[1]); }
      if (x.l.j.initialValue === undefined) d.init = r6(root.init * x.ratio);
      coupled.add(x.l);
      noted.push({ l: x.l, root, ratio: x.ratio, by: null });
      report.built.push(`coupled ${x.l.name} follows ${root.name} (ratio ${r6(x.ratio)}): moved together in the Motion studies`);
    };
    if (!root.slide) {
      for (const x of turning) { noted.push({ l: x.l, root, ratio: x.ratio, by: gear(root, x.l, x.ratio) }); coupled.add(x.l); report.built.push(`coupled ${x.l.name} follows ${root.name} (ratio ${r6(x.ratio)}): a gear mate`); }
      for (const x of sliding) { noted.push({ l: x.l, root, ratio: x.ratio, by: rack(root, x.l, x.ratio) }); coupled.add(x.l); report.built.push(`coupled ${x.l.name} follows ${root.name} (${r6(x.ratio)} mm per degree): a rack and pinion mate`); }
      continue;
    }
    // the head of the chain slides. The kernel's rack and pinion is driven from the turning side, so the first hinge that follows drives the
    // slide and the other hinges follow that hinge: the same motion, driven over the slide's range times the ratio
    const first = turning[0];
    let head: Driven, headK = 1;
    if (first) {
      noted.push({ l: first.l, root, ratio: first.ratio, by: rack(first.l, root, 1 / first.ratio) });
      coupled.add(root);
      const ends = [root.lo * first.ratio, root.hi * first.ratio].sort((p, q) => p - q);
      head = entry(first.l, root.name);
      head.lo = r6(ends[0]); head.hi = r6(ends[1]); head.init = r6(root.j.initialValue !== undefined ? root.init * first.ratio : first.l.init);
      headK = 1 / first.ratio;
      report.built.push(`coupled ${first.l.name} follows ${root.name} (${r6(first.ratio)} degrees per mm): a rack and pinion mate, driven from the hinge (${r6(ends[0])} to ${r6(ends[1])} degrees)`);
      for (const x of turning.slice(1)) { noted.push({ l: x.l, root, ratio: x.ratio, by: gear(first.l, x.l, x.ratio / first.ratio) }); coupled.add(x.l); report.built.push(`coupled ${x.l.name} follows ${root.name} (${r6(x.ratio)} degrees per mm): a gear mate with ${first.l.name}`); }
    } else { head = entry(root); coupled.add(root); }
    for (const x of sliding) soft(x, head, x.ratio * headK);
  }
  for (const l of live) if (!coupled.has(l) && !driven.some((d) => d.l === l)) entry(l);
  driven.sort((p, q) => live.indexOf(p.l) - live.indexOf(q.l));
  // the relation is kept on the follower's own mate and in the motion data
  const mateOf = new Map(mates.map((m) => [m.id as string, m]));
  for (const l of [...loose, ...noted.map((x) => x.l)]) { const m = mateOf.get(l.mate); if (m) { m.follows = followName(l); m.followRatio = l.j.ratio ?? 1; } }
  for (const l of loose) couplings.push({ joint: l.name, mate: l.mate, follows: followName(l), ratio: l.j.ratio ?? 1, by: null });
  for (const x of noted) couplings.push({ joint: x.l.name, mate: x.l.mate, follows: followName(x.l), ratio: x.l.j.ratio ?? 1, root: x.root.name, rootRatio: r9(x.ratio), by: x.by });
  const drivers: Json[] = driven.map((d) => ({ mate: d.l.mate, min: d.lo, max: d.hi, value: d.init }));
  const duration = 6;
  const keysOf = (d: Driven): Json[] => {
    if (d.of) return keysOf(d.of).map((k) => ({ ...k, v: r6((k.v as number) * (d.k ?? 1)) }));
    if (!d.l.slide && Math.abs(d.hi - d.lo) >= 359) return [{ t: 0, v: 0 }, { t: duration, v: 180, ease: 'inOut' }];
    // the whole range: from rest to one end and across to the other (played there and back), or end to end when rest is not inside the range
    return d.lo < 0 && d.hi > 0
      ? [{ t: 0, v: 0 }, { t: duration / 3, v: d.hi, ease: 'inOut' }, { t: duration, v: d.lo, ease: 'inOut' }]
      : [{ t: 0, v: d.lo }, { t: duration, v: d.hi, ease: 'inOut' }];
  };
  const tracks = (list: Driven[]): Json[] => list.map((d) => ({ driver: d.l.mate, keys: keysOf(d) }));
  const childIds = new Set(live.map((l) => l.child));
  const chained = live.some((l) => childIds.has(l.parent));
  const studies: Json[] = [];
  if (driven.length) {
    studies.push({ id: 's1', name: 'Move all joints', duration, loop: 'pingpong', clearance: 0, tracks: tracks(driven) });
    // joints that hang off or follow each other also get a study for each joint that leads (a follower without a kernel coupling plays with its leader)
    if (chained || couplings.length) driven.filter((d) => !d.of).forEach((d, k) => studies.push({ id: `s${k + 2}`, name: d.name.replace(/_/g, ' '), duration, loop: 'pingpong', clearance: 0, tracks: tracks([d, ...driven.filter((x) => x.of === d)]) }));
    if (driven.some((d) => d.init !== 0)) studies.push({ id: `s${studies.length + 1}`, name: 'Posed', duration: 2, loop: 'once', clearance: 0, tracks: driven.map((d) => ({ driver: d.l.mate, keys: [{ t: 0, v: 0 }, { t: 2, v: r6(d.init), ease: 'inOut' }] })) });
  }
  if (live.length) report.notes.push('each joint adds a 1 mm "joint pin" (or slider rail) body to the two parts it joins: the mate is anchored on those markers');
  if (couplings.some((c) => c.by)) report.notes.push('a joint that follows another through a gear or a rack and pinion mate has no Motion driver of its own: drive the joint it follows and it moves with it');
  return { lines, part: {
    format: 'ck-part', version: 1, kind: 'assembly', name: ctx.name, upAxis: 'z', rollback: null, counters: {}, variables: ctx.vars,
    features: [...comps, ...mates], seq: comps.length + mates.length + 1, bodyNames, faceAppearance: faceApp, ...(Object.keys(bodyApp).length ? { appearance: bodyApp } : {}),
    motion: { version: 1, drivers, studies, ...(couplings.length ? { couplings } : {}) },
  } };
}
