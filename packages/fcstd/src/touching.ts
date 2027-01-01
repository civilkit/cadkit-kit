// A stored solid that touches itself along an edge or in a point is sound in FreeCAD: four faces meet in that edge, or two rings of faces in that
// point. The kernel wants two faces at every edge and one ring of faces around every vertex, and the curves of a loop that comes twice to a point in
// the order they are walked. Here such an edge or vertex is written twice in the BRep text, each copy for the faces that
// belong together, and such a loop in order. No curve and no surface moves.
import { brepPlaces } from './brep';

interface Kid { sign: string; at: number; loc: number }
interface Rec { type: string; body: string[]; flags: string; kids: Kid[] }
/** An edge where it lies in the shell, with its own list of vertices; `same` tells the vertices apart by place. */
interface Edge { rec: Rec; kids: Kid[]; same: string[]; flat: boolean; own?: number }
/** One wire of a face; `order`: its curves as they are walked, when the file has them in another order and that matters */
interface Loop { kid: number; loop: Use[]; back: boolean; order?: number[] }
interface Use { edge: Edge; face: number; sign: string }

class Groups<T> {
  private readonly up = new Map<T, T>();
  find(a: T): T { let r = a; while (this.up.has(r)) r = this.up.get(r)!; return r; }
  join(a: T, b: T): void { const x = this.find(a), y = this.find(b); if (x !== y) this.up.set(x, y); }
}
const APART = 2e-7, LOOSE = 1e-6; // mm
/** A copy of a vertex, just far enough away to be another one for the kernel (it takes two within 1e-7 mm as one). */
function beside(r: Rec, nth: number): Rec {
  const [x, y, z] = r.body[1].trim().split(/\s+/).map(Number);
  return { ...r, body: [` ${Math.max(Number(r.body[0]), LOOSE)}`, `${x + nth * APART} ${y} ${z}`, ...r.body.slice(2)] };
}
/** The curves of a loop in the order they are walked: once round, never straight back on the curve just taken (a seam is there twice). */
function walk(loop: Array<{ edge: unknown; from: string; to: string }>): number[] | null {
  const round = [0], left = new Set(loop.keys());
  left.delete(0);
  let tries = 5000;
  const on = (): boolean => {
    const u = loop[round[round.length - 1]];
    if (!left.size) return u.to === loop[0].from && (loop.length === 1 || u.edge !== loop[0].edge);
    if (!tries--) return false;
    for (const k of [...left]) {
      if (loop[k].from !== u.to || loop[k].edge === u.edge) continue;
      round.push(k); left.delete(k);
      if (on()) return true;
      round.pop(); left.add(k);
    }
    return false;
  };
  return loop.length && on() ? round : null;
}
const turn = (a: string, b: string) => (a === b ? '+' : '-');
const real = (k: Kid) => k.sign === '+' || k.sign === '-';

/** The text with those edges and vertices doubled; null when there are none, or when the solid is put together in a way that is not handled. */
export function untouched(text: string): string | null {
  const head = /\nTShapes (\d+)\n/.exec(text), P = brepPlaces(text);
  if (!head || !P) return null;
  const n = Number(head[1]), L = text.slice(head.index + head[0].length).split('\n'), recs: Rec[] = [];
  let i = 0;
  for (let k = 0; k < n; k++) {
    const type = L[i++]?.trim(), body: string[] = [];
    while (i < L.length && !/^[01]{7}$/.test(L[i].trim())) body.push(L[i++]);
    const flags = L[i++];
    let t = '';
    do { if (i >= L.length) return null; t += ` ${L[i]}`; } while (!L[i++].includes('*'));
    recs.push({ type, body, flags, kids: [...t.matchAll(/([+\-ie])(\d+)\s+(\d+)/g)].map((m) => ({ sign: m[1], at: n - Number(m[2]), loc: Number(m[3]) })) });
  }
  const tail = L.slice(i).join('\n'), root = /^(\s*)([+\-ie])(\d+)(\s+\d+)/.exec(tail);
  if (!root) return null;
  const add = (r: Rec) => recs.push(r) - 1, at = (outer: number[], k: Kid) => (k.loc ? P.both(outer, P.places[k.loc]) : outer), key = (k: Kid, m: number[]) => `${k.at}@${m.map((v) => (Math.round(v * 1e6) / 1e6 || 0)).join()}`;

  for (const shell of recs.filter((r) => r.type === 'Sh')) {
    const edges = new Map<string, Edge>(), used = new Map<Edge, Use[]>(), loops: Use[][] = [], faces: Loop[][] = [];
    for (const f of shell.kids) {
      const mf = at(P.places[0], f), mine: Loop[] = [];
      recs[f.at].kids.forEach((w, kid) => {
        if (recs[w.at].type !== 'Wi' || !real(w)) return; // a point inside the face
        const mw = at(mf, w), loop: Use[] = [];
        for (const e of recs[w.at].kids) {
          if (!real(e)) continue;
          const me = at(mw, e), id = key(e, me), r = recs[e.at];
          let edge = edges.get(id);
          // (no curve in space: the tip of a cone, the pole of a sphere)
          if (!edge) edges.set(id, (edge = { rec: r, kids: r.kids.map((k) => ({ ...k })), same: r.kids.map((k) => key(k, at(me, k))), flat: !r.body.some((x) => /^\s*1(\s+\S+){4}\s*$/.test(x)) }));
          const u: Use = { edge, face: faces.length, sign: turn(turn(f.sign, w.sign), e.sign) };
          loop.push(u); used.set(edge, [...(used.get(edge) ?? []), u]);
        }
        mine.push({ kid, loop, back: turn(f.sign, w.sign) === '-' }); loops.push(loop);
      });
      faces.push(mine);
    }
    // edges with four faces: a face on each side goes with one on the other. Both ways are right; the one that keeps the faces in one piece is taken
    const joined = new Groups<number>(), four: Use[][] = [];
    let whole = true;
    for (const [e, l] of used) {
      if (e.flat) continue;
      if (l.length === 2) joined.join(l[0].face, l[1].face);
      else if (l.length === 4 && l.filter((u) => u.sign === '+').length === 2) four.push(l);
      else whole = false; // an open edge, or more faces than that
    }
    if (!whole) continue;
    for (const l of four) {
      const [a, b] = l.filter((u) => u.sign === '+'), [c, d] = l.filter((u) => u.sign === '-'), one = (x: Use, y: Use) => joined.find(x.face) === joined.find(y.face);
      const [p, q] = one(a, c) && one(b, d) && !one(a, b) ? [d, c] : [c, d];
      joined.join(a.face, p.face); joined.join(b.face, q.face);
      b.edge = q.edge = { ...a.edge, kids: a.edge.kids.map((k) => ({ ...k })), own: -1 };
    }
    // the ends of the edges that meet from face to face around a vertex
    const names = new Map<Edge, number>(), ends = new Groups<string>(), byName: Edge[] = [];
    for (const u of loops.flat()) if (!names.has(u.edge)) names.set(u.edge, byName.push(u.edge) - 1);
    const end = (u: Use, last: boolean) => `${names.get(u.edge)}/${u.edge.kids.findIndex((v) => v.sign === ((u.sign === '+') === last ? '-' : '+'))}`;
    const vertex = (id: string) => { const [e, k] = id.split('/').map(Number); return k < 0 ? '' : byName[e].same[k]; };
    for (const w of faces.flat()) {
      const loop = w.loop, round = walk(loop.map((u) => ({ edge: u.edge, from: vertex(end(u, false)), to: vertex(end(u, true)) })));
      if (!round) { whole = false; break; }
      const step = (d: number) => round.every((k, j) => round[(j + 1) % round.length] === (k + d + round.length) % round.length);
      if (!step(1) && !step(-1) && new Set(loop.map((u) => vertex(end(u, true)))).size < loop.length) w.order = w.back ? [...round].reverse() : round;
      round.forEach((k, j) => { ends.join(end(loop[k], true), end(loop[round[(j + 1) % round.length]], false)); if (loop[k].edge.flat) ends.join(end(loop[k], true), end(loop[k], false)); });
    }
    if (!whole || byName.some((e) => e.kids.filter(real).length !== 2)) continue;
    const rings = new Map<string, Map<string, string[]>>();
    byName.forEach((e, name) => e.kids.forEach((v, k) => {
      if (!real(v)) return;
      const id = `${name}/${k}`, r = rings.get(e.same[k]) ?? new Map<string, string[]>(), g = ends.find(id);
      rings.set(e.same[k], r); r.set(g, [...(r.get(g) ?? []), id]);
    }));
    for (const r of rings.values()) for (const [nth, ids] of [...r.values()].entries()) {
      if (!nth) continue;
      let to = -1;
      for (const id of ids) { const [e, k] = id.split('/').map(Number), v = byName[e].kids[k]; if (to < 0) to = add(beside(recs[v.at], nth)); byName[e].kids[k] = { ...v, at: to }; byName[e].own = -1; }
    }
    // what has changed is written anew, up to the shell
    faces.forEach((mine, f) => {
      const touched = (w: Loop) => w.order || w.loop.some((u) => u.edge.own !== undefined);
      if (!mine.some(touched)) return;
      const face = recs[shell.kids[f].at], kids = face.kids.map((k) => ({ ...k }));
      for (const w of mine) {
        if (!touched(w)) continue;
        const wire = recs[kids[w.kid].at];
        const curves = wire.kids.filter(real).map((k, j) => {
          const e = w.loop[j].edge;
          if (e.own === undefined) return k;
          if (e.own < 0) e.own = add({ ...e.rec, kids: e.kids });
          return { ...k, at: e.own };
        });
        kids[w.kid].at = add({ ...wire, kids: [...(w.order ? w.order.map((j) => curves[j]) : curves), ...wire.kids.filter((k) => !real(k))] });
      }
      shell.kids[f] = { ...shell.kids[f], at: add({ ...face, kids }) };
    });
  }
  if (recs.length === n) return null;
  // a shape is written before the ones that use it
  const RANK = ['Ve', 'Ed', 'Wi', 'Fa', 'Sh'], rank = (r: Rec) => (RANK.indexOf(r.type) + RANK.length + 1) % (RANK.length + 1);
  const order = recs.map((_, k) => k).sort((a, b) => rank(recs[a]) - rank(recs[b]) || a - b), place = new Map(order.map((k, j) => [k, j])), N = recs.length, no = (k: number) => N - place.get(k)!;
  const shapes = order.map((k) => { const r = recs[k]; return `${r.type}\n${r.body.map((x) => `${x}\n`).join('')}${r.flags}\n${r.kids.map((x) => `${x.sign}${no(x.at)} ${x.loc} `).join('')}*`; }).join('\n');
  return `${text.slice(0, head.index)}\nTShapes ${N}\n${shapes}\n${root[1]}${root[2]}${no(n - Number(root[3]))}${root[4]}${tail.slice(root[0].length)}`;
}
