// Every step of the rebuilt history against the shape FreeCAD stored for it. A step that comes out different (or could not be mapped at all)
// is replaced by its stored shape as an exact solid, with the reason; the steps before it stay as they are proven, the steps after it go on
// from the exact solid. References (edges of a rounding, faces of a wall) are looked up here, in the body as it is just before the step.
import type { Feat } from './ctx';
import type { FaceRequest, FcImport, FcStep } from './import';
import { type Attached, followTools } from './follow';
import { closure, labelsOf, ordered, sealBodies } from './plan';
import { fcstdResolvers } from './resolve';
import { type FcKernel, type StoredShapes, isTooLong, isWhy, measurePart, openOn, OUT_OF_TIME, ROOM, stopClock, timeUp, workOf } from './stored';

/** The most that is spent on other readings, in features rebuilt: for a step, and for all steps of a file. */
export const STEP_WORK = 8000, FILE_WORK = 24000;

export async function verifySteps(kernel: FcKernel, shapes: StoredShapes, imp: FcImport, /** the shapes the document shows, in their places */ finals: Array<{ object: string; file: string; place?: number[] }> = []): Promise<FcImport> {
  const plan = imp.plan;
  if (!plan) return imp;
  const { bodyOf, names } = plan, resolvers = fcstdResolvers(openOn(kernel) as Parameters<typeof fcstdResolvers>[0]);
  const all = new Map(imp.part.features.map((f) => [f.id as string, f]));
  let kept: Feat[] = [];
  const nextId = (label: string) => { const id = `F${imp.part.seq++}`; bodyOf.set(id, label); return id; };
  const say = (s: FcStep, code: string, message: string) => imp.warnings.push({ object: s.fc, code, message });

  /** the labels that go into body `label` through a combine, and itself */
  const family = (label: string, feats: Feat[]): Set<string> => {
    const out = new Set([label, ...(plan!.beside.get(label) ?? [])]);
    for (let grown = true; grown;) {
      grown = false;
      for (const f of feats) if (f.type === 'combine' && out.has(bodyOf.get(f.id as string)!)) { const t = bodyOf.get(`${f.id}.tool`)!; if (!out.has(t)) { for (const l of [t, ...(plan!.beside.get(t) ?? [])]) out.add(l); grown = true; } }
    }
    return out;
  };
  /** the part with only what body `label` is made of */
  const alone = async (feats: Feat[], label: string): Promise<FcImport['part']> => {
    const fam = family(label, feats), features = closure(feats, feats.filter((f) => fam.has(bodyOf.get(f.id as string) ?? '')).map((f) => f.id as string));
    return seal(features);
  };
  /** the part with these features, each saying which body it works on */
  async function seal(features: Feat[]): Promise<FcImport['part']> {
    const named = () => labelsOf(plan!, features).length > 1 || features.some((f) => f.type === 'deleteBody');
    for (let n = 0; n < 200; n++) {
      const need = sealBodies(plan!, features, named()).find((q) => !asked.has(`${q.feature} ${q.label}`));
      if (!need) break;
      const key = `${need.feature} ${need.label}`;
      asked.add(key);
      const face = await faceOf(await alone(features.slice(0, features.findIndex((f) => f.id === need.feature)), need.label));
      if (face) faces.set(key, face);
    }
    return { ...imp.part, features, ...(named() ? { bodyRules: 2 } : {}) };
  }
  const asked = new Set<string>(), faces = plan.face;
  async function faceOf(part: FcImport['part'], of?: (feature: string) => boolean): Promise<string | null> {
    const r = await kernel.request({ type: 'regen', tag: 'fc-face', part });
    const faces = ((r.result as { body?: { faces?: Array<{ id: string }> } } | null)?.body?.faces ?? []).map((f) => f.id).filter((f) => !of || of(f.split('.')[0]));
    return faces.find((f) => !f.includes('~')) ?? faces[0] ?? null;
  }

  const follow = followTools({ kernel, part: (feats, label) => (label ? alone(feats, label) : seal(feats)), nextId: () => nextId(on) });
  /** Sketches put on a face (`standing`), those since the last proven step (`undo`), and the body being worked on. */
  let undo: Array<{ rq: FaceRequest; step: FcStep; a: Attached }> = [], on = '';
  const standing = new Set<(typeof undo)[number]>(), late = () => { const now = new Set(kept.map((f) => f.id)); return [...all.values()].filter((f) => !now.has(f.id)); };
  const fixed = (rq: FaceRequest, why: string) => { loose(rq); imp.warnings.push({ object: rq.fc, code: 'fixedPlane', message: `it stands on a fixed plane and does not follow a change of size below it: ${why}`, feature: rq.feature }); };
  const loose = (rq: FaceRequest) => { const i = imp.warnings.findIndex((w) => w.feature === rq.feature && w.code === 'fixedPlane'); if (i >= 0) imp.warnings.splice(i, 1); };
  /** Put the sketches of a step on their faces; what cannot follow says why. */
  async function attach(list: FaceRequest[], step: FcStep, label: string): Promise<void> {
    for (const rq of list) {
      const s = rq.stand!, at = kept.findIndex((f) => f.id === s.sketch);
      if (at < 0) continue;
      on = label;
      const made = [...steps.filter((x) => x !== step && x.fc === s.obj)].reverse(), from = made.find((x) => x.body === label) ?? made[0];
      const last = from ? Math.max(-1, ...from.features.map((id) => kept.findIndex((f) => f.id === id))) + 1 : 0;
      const stages = [{ upTo: at, label }, ...(last > 0 && last <= at && !(last === at && from!.body === label) ? [{ upTo: last, label: from!.body }] : []), { upTo: at }].filter((q) => q.upTo > 0);
      const feats = [...kept], a = await follow.attach(feats, late(), s, stages, s.obj);
      if (typeof a === 'string') { fixed(rq, a); continue; }
      kept = feats;
      for (const id of a.made) all.set(id, kept.find((f) => f.id === id)!);
      step.features = [...a.made, ...step.features.filter((id) => !(a.plane?.gone && id === a.plane.old.id))];
      for (const id of a.made) open.get(label)?.ids.add(id);
      loose(rq);
      const u = { rq, step, a };
      undo.push(u); standing.add(u);
    }
  }
  /** Take the sketches off their faces again: those that were. */
  function detach(list = undo): typeof undo {
    if (list === undo) undo = [];
    for (const u of [...list].reverse()) {
      kept = [...kept];
      follow.detach(kept, late(), u.a);
      const made = new Set(u.a.made);
      u.step.features = [...(u.a.plane?.gone ? [u.a.plane.old.id as string] : []), ...u.step.features.filter((id) => !made.has(id))];
      standing.delete(u);
    }
    return list;
  }
  /** A sketch whose face went away, because an exact solid took the place of the features that made it, goes back to its fixed plane. */
  function mend(): void {
    const now = new Map(kept.map((f) => [f.id as string, f]));
    for (const u of [...standing]) {
      const sk = now.get(u.a.sketch);
      if (!sk) { standing.delete(u); continue; }
      const on = JSON.stringify([sk.plane, ...u.a.made.map((id) => now.get(id) ?? { gone: 'F0' })]);
      if ([...on.matchAll(/\bF\d+\b/g)].every((m) => now.has(m[0]))) continue;
      detach([u]);
      fixed(u.rq, `what made ${u.rq.stand!.sub} of ${u.rq.stand!.obj} is an exact solid here`);
    }
  }
  /** Body `label` against the shape of a step; when a sketch of it stands on another body, that one is in the part too. */
  async function against(feats: Feat[], label: string, step: FcStep): ReturnType<StoredShapes['sameSolid']> {
    const fam = family(label, feats), part = await alone(feats, label);
    if (labelsOf(plan!, part.features).every((l) => fam.has(l))) return shapes.sameSolid(part, step.shape!, { place: step.place });
    return inWhole(part.features, label, step);
  }

  /** Fill in the references of a step; the reason when one is not found. */
  async function refer(ids: Set<string>, label: string, step: FcStep): Promise<string> {
    for (const rq of (imp.faceRequests ?? []).filter((r) => ids.has(r.feature) && !r.optional)) {
      const before = await alone(kept, label);
      const hits = before.features.length ? await resolvers.faces(before, rq.faces, { frames: !!rq.needFrame }).catch(() => null) : null;
      if (hits && hits.every((h) => h && (!rq.needFrame || h.frame))) {
        const own = new Set([...kept.map((f) => f.id as string), ...step.features]), part = { ...imp.part, features: [...kept, ...step.features.map((id) => all.get(id)!), ...[...all.values()].filter((f) => !own.has(f.id as string))] };
        if (rq.apply(part, hits.map((h) => h!.id), hits.map((h) => h!.frame)) !== false) {
          const left = new Set(part.features.map((f) => f.id as string)); // (a plane feature the face takes the place of)
          step.features = step.features.filter((id) => left.has(id));
          continue;
        }
      }
      return `${rq.names.join(', ')} is not on the body`;
    }
    for (const rq of imp.edgeRequests.filter((r) => ids.has(r.feature))) {
      const own = kept.concat(step.features.map((id) => all.get(id)!)), at = own.findIndex((f) => f.id === rq.feature), before = await alone(own.slice(0, at), label);
      const src = rq.shape ? await shapes.load(rq.shape, rq.place) : null;
      const list = src && !isWhy(src) ? src.edges : [];
      const want = rq.names.flatMap((n, i): Array<{ n: string; i: number; p: [number, number, number] }> => {
        const q = Number(n.slice(4));
        if (n.startsWith('Face')) return list.filter((e) => e.faces.includes(q) && !e.degenerate && new Set(e.faces).size > 1).map((e) => ({ n, i, p: e.mid as [number, number, number] }));
        return [{ n, i, p: (list[q - 1]?.mid as [number, number, number] | undefined) ?? rq.points[i] }];
      });
      let refs = want.length ? await resolvers.edges(before, want.map((w) => w.p)).catch(() => null) : null;
      if (refs?.some((x) => !x)) refs = await through(before, want.map((w) => w.p), refs);
      // picked where a face closes on itself, or runs on into the next: there is nothing to round, and FreeCAD passes over it
      const none = refs?.some((x) => !x) && refs.some((x) => x) ? await onFaces(before, want.map((w) => w.p), refs) : new Set<number>();
      const lost = refs ? want.filter((_, i) => !refs[i] && !none.has(i)).map((w) => w.n) : rq.names;
      if (!refs || lost.length) return `${lost.slice(0, 6).join(', ')}${lost.length > 6 ? ` and ${lost.length - 6} more` : ''} not found on the body`;
      const once = new Set<string>(); // two pieces there may be one edge here
      (all.get(rq.feature) as { edges: unknown }).edges = refs.flatMap((r, i) => (!r ? [] : rq.radii ? [{ ...r, radius: rq.radii[want[i].i] }] : [r])).filter((r) => { const q = JSON.stringify(r); return !once.has(q) && !!once.add(q); });
    }
    return '';
  }

  /** Which of the points without an edge lie on a face of the body. */
  async function onFaces(part: FcImport['part'], points: number[][], refs: Array<unknown>): Promise<Set<number>> {
    const miss = refs.flatMap((r, i) => (r ? [] : [i]));
    await kernel.request({ type: 'regen', tag: 'fc-edge', part });
    const r = await kernel.request({ type: 'closestPoint', tag: 'fc-edge', points: miss.map((i) => points[i]), on: 'face', opts: ROOM });
    const got = (r.result as { results?: Array<{ nearest?: { distance?: number }; distance?: number } | null> } | null)?.results ?? [];
    return new Set(miss.filter((_, q) => ((got[q]?.nearest ?? got[q])?.distance ?? 1) < 1e-3));
  }
  /** The edges the points lie on, for those not found by their middle: a circle may begin elsewhere, and an edge may be cut in other pieces. */
  async function through(part: FcImport['part'], points: Array<[number, number, number]>, refs: Array<Record<string, unknown> | null>): Promise<Array<Record<string, unknown> | null>> {
    type Near = { nearest?: { distance?: number; entity?: { id?: string } }; distance?: number; entity?: { id?: string } };
    const tag = 'fc-edge', miss = refs.flatMap((r, i) => (r ? [] : [i]));
    await kernel.request({ type: 'regen', tag, part });
    const r = await kernel.request({ type: 'closestPoint', tag, points: miss.map((i) => points[i]), on: 'edge', opts: ROOM });
    const got = ((r.result as { results?: Array<Near | null> } | null)?.results ?? []).map((x) => { const n = x?.nearest ?? x; return n && Math.abs(n.distance ?? 1) < 1e-3 ? n.entity?.id : undefined; });
    const named = miss.flatMap((i, q) => (got[q] ? [{ i, name: got[q]! }] : []));
    if (!named.length) return refs;
    const a = await kernel.request({ type: 'resolve', tag, descriptions: named.map((n) => ({ kind: 'edge', name: n.name })) });
    const out = [...refs];
    ((a.result as { results?: Array<{ matches?: Array<{ ref?: Record<string, unknown> }> }> } | null)?.results ?? []).forEach((x, q) => { if (x.matches?.length === 1) out[named[q].i] = x.matches[0].ref ?? null; });
    return out;
  }

  /** Body `label` may be several solids (copies of a pattern, a shape of the file with two). `d` takes away those with its name: the others are found by a face of what is left, and go with it. */
  async function solidsOf(feats: Feat[], label: string, d: Feat, tool = false): Promise<Array<{ face: string }>> {
    const more: Array<{ face: string }> = [];
    plan!.more.set(d.id as string, more);
    for (let n = 0; n < 60; n++) {
      const part = await (tool ? seal([...feats, d]) : alone([...feats, d], label)), fam = family(label, part.features), only = labelsOf(plan!, part.features).every((l) => fam.has(l));
      const face = await faceOf(part, only ? undefined : (id) => fam.has(bodyOf.get(id) ?? '')); // (a sketch of it may stand on another body, which is in the part then)
      if (!face || more.some((q) => q.face === face)) break;
      more.push({ face });
    }
    return more;
  }
  /** The names of solids as they are now; call the result to have them back. */
  const holdNames = () => { const was = new Map(plan!.more); return () => { plan!.more.clear(); for (const [q, v] of was) plan!.more.set(q, v); }; };
  /** All solids of a body, each by a face. */
  async function lumps(feats: Feat[], label: string): Promise<Array<{ face: string }>> {
    const d: Feat = { type: 'deleteBody', id: `F${imp.part.seq++}.probe`, probe: true, mode: 'delete', bodies: [] };
    bodyOf.set(d.id as string, label);
    const all = await solidsOf(feats, label, d, true);
    bodyOf.delete(d.id as string); plan!.more.delete(d.id as string);
    return all;
  }
  /** The solids the tool of the combine `id` is made of, named as they are. */
  async function toolSolids(feats: Feat[], id: string): Promise<void> {
    const T = bodyOf.get(`${id}.tool`)!, d: Feat = { type: 'deleteBody', id: `${id}.probe`, probe: true, mode: 'delete', bodies: [] };
    bodyOf.set(d.id as string, T);
    const all = await solidsOf(feats.slice(0, feats.findIndex((f) => f.id === id)), T, d, true); // (the copies may have the name of the first, and a combine takes one body for a name)
    if (all.length) plan!.more.set(id, all); else plan!.more.delete(id);
    bodyOf.delete(d.id as string); plan!.more.delete(d.id as string);
  }
  /** The patterns of body `label` made on their own and then put to it: in one with other bodies the copies would join, or cut, whatever they touch. */
  async function ownTools(feats: Feat[], label: string): Promise<{ feats: Feat[]; /** what was added for each pattern */ added: Map<string, string[]> } | null> {
    const byId = new Map(feats.map((f) => [f.id as string, f])), out: Feat[] = [], made: string[] = [], added = new Map<string, string[]>();
    for (const f of feats) {
      const seeds = /^([lc]pattern|mirror)$/.test(f.type as string) && bodyOf.get(f.id as string) === label ? ((f.seeds as string[] | undefined) ?? []).map((s) => byId.get(s)) : [];
      const cut = seeds[0]?.op === 'cut', fits = seeds.length > 0 && seeds.every((s) => s && bodyOf.get(s.id as string) === label && (s.type === 'revolve' || (s.type === 'extrude' && /^(blind|mid)$/.test(s.end as string))) && (s.op === 'cut') === cut && s.op !== 'intersect');
      if (seeds.length && !fits) return null;
      if (!fits) { out.push(f); continue; }
      const more: string[] = []; // each of what it repeats is a tool of its own: a second one would be added to whatever it touches
      seeds.forEach((q, i) => { // (a cut runs against the normal of its sketch, what is added along it)
        const T = `${label}/${f.id as string}/${i}`, nth = i ? ` ${i + 1}` : '', own = nextId(T), pattern = i ? nextId(T) : f.id as string, id = nextId(label);
        names.set(T, `${f.name as string} (tool${nth})`);
        bodyOf.set(pattern, T); bodyOf.set(`${id}.tool`, T);
        out.push({ ...q!, id: own, op: 'add', name: `${q!.name as string} (tool)`, ...(cut && q!.type === 'extrude' ? { flip: !q!.flip } : {}) }, { ...f, id: pattern, seeds: [own], name: `${f.name as string}${nth}` }, { type: 'combine', id, op: cut ? 'cut' : 'union', target: {}, tools: [] });
        made.push(id); more.push(own, ...(i ? [pattern] : []), id);
      });
      added.set(f.id as string, more);
    }
    if (!made.length) return null;
    for (const id of made) await toolSolids(out, id);
    return { feats: out, added };
  }

  /** Solids that are added clear of the body lose its name: make each on its own and unite them, which keeps it. */
  function apart(feats: Feat[], label: string): Feat[] | null {
    let begun = false, some = false;
    const out: Feat[] = [];
    for (const f of feats) {
      out.push(f);
      if (bodyOf.get(f.id as string) === label && f.type === 'importStep') begun = true;
      if (bodyOf.get(f.id as string) !== label || !(f.op === 'add' || f.op === 'newBody')) continue;
      if (!begun) { begun = true; continue; }
      const T = `${label}/${f.id as string}`, id = nextId(label);
      names.set(T, `${names.get(label)} ${f.id as string}`);
      bodyOf.set(f.id as string, T); bodyOf.set(`${id}.tool`, T);
      out.push({ type: 'combine', id, op: 'union', target: {}, tools: [] });
      some = true;
    }
    return some ? out : null;
  }

  /** Other readings of a step that did not come out as stored; one of them is taken only when it does. */
  async function* variants(feats: Feat[], step: FcStep, own: Set<string>, label: string, why: string): AsyncGenerator<Feat[]> {
    const mine = new Set([...step.features, ...own]), swap = (change: (f: Feat) => Feat | null) => { let some = false; const out = feats.map((f) => { const g = mine.has(f.id as string) ? change(f) : null; some ||= !!g; return g ?? f; }); return some ? out : null; };
    // FreeCAD keeps a cut that takes nothing away without a word; ours is an error, so it stays in the tree switched off
    let list = feats;
    for (let said = why, n = 0; n < 40 && !spent(); n++) {
      const idle = /^(F\d+): .*(cutNoEffect|removes nothing|cut runs away|has no material)/.exec(said)?.[1];
      if (!idle || !list.some((f) => f.id === idle && !f.suppressed)) break;
      list = list.map((f) => (f.id === idle ? { ...f, suppressed: true } : f));
      const m = await measurePart(kernel, await alone(list, label));
      if (!isWhy(m)) { yield list; break; }
      said = m.why;
    }
    const miss = /^(F\d+): missingReference/.exec(why)?.[1], named = holdNames(); // (names of solids fit this reading of the step only)
    const within = new Set(feats.filter((f) => f.type === 'combine' && mine.has(f.id as string)).flatMap((f) => [...family(bodyOf.get(`${f.id as string}.tool`)!, feats)]));
    // a cut into a body of several solids reaches the one that has the name: all of them are named
    if (/^the (volume|area) differs|solids? instead of|has no material/.test(why)) {
      let some = false;
      for (const L of new Set([label, ...within])) if (!spent()) { // (a tool is right on its own; next to other bodies its pieces do not grow together)
        const cuts = feats.filter((f) => f.op === 'cut' && f.type !== 'combine' && bodyOf.get(f.id as string) === L && (L !== label || mine.has(f.id as string))), solids = cuts.length && cuts.length <= 40 ? await lumps(feats.slice(0, feats.indexOf(cuts[0])), L) : [];
        if (solids.length > 1) { some = true; for (const f of cuts) plan!.more.set(f.id as string, solids); }
      }
      if (some) yield [...feats];
    }
    // a tool of several solids that do not touch: a combine takes one of them for the name of the body, the others are named by a face
    for (const f of feats) if (f.type === 'combine' && bodyOf.has(`${f.id as string}.tool`) && (mine.has(f.id as string) || within.has(bodyOf.get(f.id as string)!)) && f.id !== miss && !spent()) {
      const id = f.id as string, had = plan!.more.get(id)?.length ?? (f.tools as unknown[]).length;
      await toolSolids(feats, id);
      if ((plan!.more.get(id)?.length ?? 0) > had) yield [...feats];
    }
    named();
    // the copies of a tool have other faces than were thought
    if (miss && bodyOf.has(`${miss}.tool`) && feats.some((f) => f.id === miss)) {
      await toolSolids(feats, miss);
      yield [...feats];
      // a pattern of several features joins the body it is the tool for: the tool is made first
      const fam = family(bodyOf.get(`${miss}.tool`)!, feats), need = new Set(closure(feats, feats.filter((f) => fam.has(bodyOf.get(f.id as string)!)).map((f) => f.id as string)).map((f) => f.id)), first = [...feats.filter((f) => need.has(f.id)), ...feats.filter((f) => !need.has(f.id))];
      await toolSolids(first, miss);
      yield first;
    }
    // which way a draft leans, and which face the first leg of a chamfer is on, follow the order of the faces in FreeCAD
    const turned = swap((f) => (f.type === 'draft' || (f.type === 'chamfer' && f.chamferType !== 'equal') ? { ...f, flip: !f.flip } : null));
    if (turned) yield turned;
    // FreeCAD's roundings always go on along edges that continue the picked ones, and smooth the corners of a rim
    const on = (x: Feat, turn = false) => swap((f) => ((turn ? f.type === 'chamfer' && f.chamferType !== 'equal' : f.type === 'fillet' || f.type === 'chamfer') ? { ...f, ...x, ...(turn ? { flip: !f.flip } : {}) } : null));
    const refused = feats.some((f) => mine.has(f.id as string) && (f.type === 'fillet' || f.type === 'chamfer') && why.startsWith(`${f.id as string}: `)); // (another corner is no help to a blend that is not made at all)
    for (const v of [on({ propagate: true }), on({ propagate: true }, true), ...(refused ? [] : [...['smooth', 'sharp'].map((cornerStyle) => swap((f) => (f.type === 'fillet' ? { ...f, propagate: true, cornerStyle } : null))), swap((f) => (f.type === 'chamfer' ? { ...f, propagate: true, cornerStyle: 'flat' } : null))]), on({ propagate: true, tangentAngle: 0.1 })]) if (v) yield v; // (lines a hair off tangent are one chain in FreeCAD)
    // FreeCAD takes a smooth edge that is picked with the others as a part of the chain; ours refuses it (and names only the first): the chain is followed without them
    const smooth = / are tangent all along the picked edge/, at = smooth.test(why) ? feats.findIndex((f) => f.id === why.split(':')[0] && mine.has(f.id as string)) : -1, picks = (feats[at]?.edges as unknown[] | undefined) ?? [];
    if (picks.length > 1 && picks.length <= 60) {
      const left: unknown[] = [];
      for (const e of picks) { if (spent()) return; const m = await measurePart(kernel, await alone([...feats.slice(0, at), { ...feats[at], edges: [e] }], label)); if (!isWhy(m) || !smooth.test(m.why)) left.push(e); }
      if (left.length && left.length < picks.length) yield feats.map((f, i) => (i === at ? { ...f, edges: left, propagate: true } : f));
    }
    for (const id of mine) for (const o of plan!.other.get(id) ?? []) yield feats.map((f) => (f.id === id ? { ...o, id, name: f.name } : f));
    // a pattern of a feature and the roundings on it: ours repeats the features that make material
    const kinds = new Map(feats.map((f) => [f.id as string, f.type as string])), bare = swap((f) => {
      const seeds = f.seeds as string[] | undefined, left = seeds?.filter((s) => !/^(fillet|chamfer|draft|shell)$/.test(kinds.get(s) ?? ''));
      return seeds && left!.length && left!.length < seeds.length ? { ...f, seeds: left } : null;
    });
    if (bare) yield bare;
    if (labelsOf(plan!, feats).length > 1) { const v = apart(feats, label); if (v) yield v; }
    // a sketch with outlines over each other, or lines across it: FreeCAD takes some of them for the profile; the others become construction
    if (/^the (volume|area) differs|solids? instead of|noClosedProfile/.test(why)) for (const s of feats) if (s.type === 'sketch' && mine.has(s.id as string)) {
      const user = feats.find((f) => f.sketch === s.id && mine.has(f.id as string) && /^(extrude|revolve)$/.test(f.type as string)), cut = cutLines(s);
      for (const t of cut ? [s, cut] : [s]) {
        const list = t === s ? feats : feats.map((f) => (f === s ? t : f));
        if (t !== s) yield list;
        if (user) for (const regions of await areas(list, t, user, step)) {
          yield list.map((f) => (f.sketch === s.id && mine.has(f.id as string) ? { ...f, regions } : f));
          // areas side by side come out of one extrusion with a wall between them: FreeCAD's are one solid
          if (regions.length > 1 && regions.length <= 40 && user.type === 'extrude' && user.op !== 'cut' && /^the area differs|solids? instead of/.test(why)) yield list.flatMap((f) => (f.sketch !== s.id || !mine.has(f.id as string) ? [f] : regions.map((one, i) => {
            if (!i) return { ...f, regions: [one] };
            const id = nextId(label);
            return { ...f, id, op: 'add', name: `${f.name as string} ${i + 1}`, regions: [one] };
          })));
        }
      }
      for (const v of outlines(s)) yield feats.map((f) => (f === s ? v : f));
    }
    // pieces that only meet through a later one stay solids of their own: all solids of the body are joined at the end of the step
    if (/^the (volume|area) differs|solids? instead of/.test(why) && feats.some((f) => mine.has(f.id as string) && (f.op === 'add' || f.op === 'union'))) {
      const all = await lumps(feats, label), id = nextId(label);
      if (all.length > 1) {
        plan!.more.set(`${id}.to`, all.slice(0, 1)); plan!.more.set(id, all.slice(1));
        yield [...feats, { type: 'combine', id, name: `${step.fc} joined`, op: 'union', target: {}, tools: [] }];
      }
    }
  }

  /** Lines that lie partly on each other, cut where they begin and end (the kernel does not): the whole line stays as a construction line. */
  function cutLines(s: Feat): Feat | null {
    type P = { id: string; x: number; y: number };
    type E = { id: string; type: string; p1: string; p2: string; construction?: boolean };
    const pts = new Map((s.points as P[]).map((p) => [p.id, p])), es = s.entities as E[], lines = es.filter((e) => e.type === 'line' && !e.construction), ends = new Set(lines.flatMap((e) => [e.p1, e.p2]));
    const on = (e: E, p: P) => { const a = pts.get(e.p1)!, b = pts.get(e.p2)!, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l; return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l < 1e-5 && t > 1e-5 && t < l - 1e-5 ? t : 0; };
    const cuts = new Map<string, string[]>();
    for (const e of lines) {
      const over = lines.some((o) => o !== e && [o.p1, o.p2].some((q) => on(e, pts.get(q)!)) && Math.abs((pts.get(o.p2)!.x - pts.get(o.p1)!.x) * (pts.get(e.p2)!.y - pts.get(e.p1)!.y) - (pts.get(o.p2)!.y - pts.get(o.p1)!.y) * (pts.get(e.p2)!.x - pts.get(e.p1)!.x)) < 1e-6 * Math.max(1, Math.hypot(pts.get(e.p2)!.x - pts.get(e.p1)!.x, pts.get(e.p2)!.y - pts.get(e.p1)!.y)));
      if (over) cuts.set(e.id, [...ends].map((q) => ({ q, t: on(e, pts.get(q)!) })).filter((x) => x.t).sort((a, b) => a.t - b.t).map((x) => x.q));
    }
    if (!cuts.size) return null;
    const pieces = [...cuts].flatMap(([id, mid]) => { const e = es.find((x) => x.id === id)!, at = [e.p1, ...mid, e.p2]; return at.slice(1).map((q, i) => ({ type: 'line', id: `${id}c${i + 1}`, p1: at[i], p2: q })); });
    return { ...s, entities: [...es.map((e) => (cuts.has(e.id) ? { ...e, construction: true } : e)), ...pieces] };
  }

  /**
   * The areas the curves of a sketch enclose, some of them left out: each choice as one curve for every area taken. First the choice the
   * stored shape shows (an area is taken when there is material behind it, or none after a cut), then the others, when they are few.
   */
  async function areas(feats: Feat[], s: Feat, user: Feat, step: FcStep): Promise<string[][]> {
    type Area = { outer: Array<{ tag: string }>; holes: Array<Array<{ tag: string }>> };
    const cut = user.op === 'cut', back = user.type === 'extrude' && cut !== !!user.flip, D = 0.02;
    const r = await kernel.request({ type: 'regen', tag: 'fc-face', part: { ...imp.part, features: [...closure(feats, [s.id as string]), { type: 'extrude', id: 'Fprobe', op: 'add', sketch: s.id, end: 'blind', depth: D, ...(back ? { flip: true } : {}) }] } });
    const res = r.result as { sketches?: Array<[string, { frame: { z: number[] }; profiles?: { regions?: Area[] } }]>; body?: { faces?: Array<{ id: string }>; mesh?: { positions?: { data?: Float32Array }; triFace?: { data?: Uint32Array } } } } | null;
    const sk = (res?.sketches ?? []).find((x) => x[0] === s.id)?.[1], all = sk?.profiles?.regions ?? [];
    if (!sk || all.length < 2 || all.length > 400) return [];
    const tags = all.map((a) => new Set(a.outer.map((e) => e.tag)));
    const named = (inside: (i: number) => boolean): string[] | null => { const ids = all.map((_, i) => (inside(i) ? [...tags[i]].find((t) => tags.every((o, q) => q === i || inside(q) || !o.has(t))) : '')); return ids.every((t) => t !== undefined) ? ids.filter(Boolean) as string[] : null; };
    const out: string[][] = [];
    // a point in the largest triangle of each area
    const pos = res?.body?.mesh?.positions?.data, tri = res?.body?.mesh?.triFace?.data, faces = res?.body?.faces ?? [], best = new Map<number, { size: number; at: number[] }>();
    if (pos && tri) for (let t = 0; t < tri.length; t++) {
      const m = /^Fprobe\.C0(?:~(\d+))?$/.exec(faces[tri[t]]?.id ?? '');
      if (!m) continue;
      const q = [0, 1, 2].map((c) => [0, 1, 2].map((x) => pos[t * 9 + c * 3 + x])), u = q[1].map((v, x) => v - q[0][x]), w = q[2].map((v, x) => v - q[0][x]);
      const size = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]), i = Number(m[1] ?? 1) - 1;
      if (size > (best.get(i)?.size ?? 0)) best.set(i, { size, at: [0, 1, 2].map((x) => (q[0][x] + q[1][x] + q[2][x]) / 3) });
    }
    const want = step.shape ? await shapes.load(step.shape, step.place) : null;
    if (best.size === all.length && want && !isWhy(want)) {
      // C0 is the lower end along the normal: it is the sketch itself, or the far end of a probe that runs back
      const z = sk.frame.z, off = user.type === 'revolve' ? (back ? D : 0) : D / 2;
      const c = await kernel.request({ type: 'closestPoint', tag: want.tag, points: all.map((_, i) => best.get(i)!.at.map((v, x) => v + z[x] * off)) });
      const got = (c.result as { results?: Array<{ inside?: boolean }> } | null)?.results ?? [], ids = named((i) => !!got[i]?.inside !== cut);
      if (ids?.length) out.push(ids);
    }
    if (all.length > 6) return out;
    for (let left = 1; left < all.length; left++) for (let set = 1; set < (1 << all.length) - 1; set++) {
      if (all.filter((_, i) => !((set >> i) & 1)).length !== left) continue;
      const ids = named((i) => !!((set >> i) & 1));
      if (ids) out.push(ids);
    }
    return out;
  }

  /** The sketch with one group of its curves (joined end to end, or crossing the rest) turned into construction lines. */
  function outlines(s: Feat): Feat[] {
    type E = { id: string; type: string; p1?: string; p2?: string; c?: string; r?: number; construction?: boolean };
    const es = (s.entities as E[]).filter((e) => !e.construction && e.type !== 'point'), ends = (e: E) => [e.p1, e.p2].filter(Boolean) as string[];
    if (es.length < 2 || es.length > 400) return [];
    const at = new Map<string, E[]>();
    for (const e of es) for (const p of ends(e)) at.set(p, [...(at.get(p) ?? []), e]);
    const groups: E[][] = [], seen = new Set<E>();
    const spread = (from: E, through: (p: string) => boolean) => { const g = [from]; seen.add(from); for (let i = 0; i < g.length; i++) for (const p of ends(g[i])) if (through(p)) for (const n of at.get(p)!) if (!seen.has(n)) { seen.add(n); g.push(n); } return g; };
    // chains between points where more than two curves meet
    if ([...at.values()].some((l) => l.length > 2)) for (const e of es) if (!seen.has(e)) groups.push(spread(e, (p) => at.get(p)!.length === 2));
    seen.clear();
    const whole: E[][] = []; // whole outlines; circles of one size together
    for (const e of es) if (!seen.has(e)) whole.push(e.r !== undefined && !ends(e).length ? es.filter((q) => q.r === e.r && !ends(q).length && (seen.add(q), true)) : spread(e, () => true));
    if (whole.length > 1) groups.push(...whole);
    return groups.filter((g) => g.length < es.length).sort((a, b) => a.length - b.length).slice(0, 12).map((g) => { const off = new Set(g.map((e) => e.id)); return { ...s, entities: (s.entities as E[]).map((e) => (off.has(e.id) ? { ...e, construction: true } : e)) }; });
  }

  /** The bodies that go into another one through the combines `which` picks, and what goes into them. */
  const toolsOf = (which: (f: Feat) => boolean) => new Set(kept.filter((f) => f.type === 'combine' && which(f)).flatMap((f) => [...family(bodyOf.get(`${f.id as string}.tool`)!, kept)]));
  /** `list` without these bodies, as far as nothing else needs them. */
  const without = (tools: Set<string>, list: Feat[]) => (tools.size ? closure(list, list.filter((f) => !tools.has(bodyOf.get(f.id as string)!)).map((f) => f.id as string)) : list);
  /** Sketches and planes that these features use and that went away with a step that is held: a body that is read twice has its sketches once. */
  function shared(ids: string[]): string[] {
    const here = new Set([...kept.map((f) => f.id as string), ...ids]), out: string[] = [];
    const need = (id: string) => {
      const { name: _, ...f } = all.get(id)!;
      for (const [q] of JSON.stringify(f).matchAll(/\bF\d+\b/g)) if (!here.has(q) && /^(sketch|plane)$/.test(all.get(q)?.type as string)) { here.add(q); need(q); out.push(q); }
    };
    for (const id of ids) if (all.has(id)) need(id);
    return out;
  }

  const steps: FcStep[] = [];
  /** The work of the other readings: of the step being read, and of the whole file. What is over the limit is not tried, on every machine alike. */
  let from = workOf(kernel), others = 0;
  const spent = () => workOf(kernel) - from > STEP_WORK || others + workOf(kernel) - from > FILE_WORK || timeUp(kernel);
  /** label -> where the features that are not proven yet begin, and their steps */
  const open = new Map<string, { ids: Set<string>; steps: FcStep[] }>();
  for (const step of ordered(plan, imp.part.features, imp.steps, (imp.faceRequests ?? []).flatMap((r) => r.stand ?? []))) {
    const label = step.body ?? '', wait = open.get(label) ?? { ids: new Set<string>(), steps: [] as FcStep[] };
    open.set(label, wait);
    steps.push(step);
    let why = step.held ?? (timeUp(kernel) ? OUT_OF_TIME : '');
    if (!why) {
      why = await refer(new Set(step.features), label, step);
      // a face to run up to that is not there: the length that reaches it
      if (why) for (const id of step.features) { const o = plan.other.get(id)?.[0]; if (o && all.get(id)?.end === 'upToFace') { all.set(id, { ...o, id, name: all.get(id)!.name }); why = ''; } }
      step.features = [...shared(step.features), ...step.features];
      for (const id of step.features) if (all.has(id) && !kept.some((f) => f.id === id)) { kept.push(all.get(id)!); wait.ids.add(id); }
      wait.steps.push(step);
      if (!why) await attach((imp.faceRequests ?? []).filter((r) => r.optional && r.stand && step.features.includes(r.feature)), step, label);
      const f = step.type === 'combine' ? bodyOf.get(`${step.features[0]}.tool`) : undefined;
      if (f) { for (const id of open.get(f)?.ids ?? []) wait.ids.add(id); open.delete(f); }
      if (step.tool && !why) continue;
    }
    if (!why && step.shape) {
      let c = await against(kept, label, step), off: typeof undo = [];
      if (c.same) undo = [];
      else if (undo.length && !/^it cannot be checked/.test(c.diff)) { // is it a sketch on a face that makes the difference?
        off = detach();
        const d = await against(kept, label, step);
        if (d.same) { c = d; for (const u of off) fixed(u.rq, 'on its face the body does not come out as stored'); }
      }
      if (!c.same && /^it cannot be checked/.test(c.diff)) {
        const m = await measurePart(kernel, await alone(kept, label));
        if (isWhy(m)) why = m.why; else { say(step, 'notChecked', c.diff); continue; } // the last check of the part decides
      } else if (!c.same) {
        why = c.diff;
        const forget = holdNames(), was = new Map(bodyOf), back = () => { bodyOf.clear(); for (const [q, v] of was) bodyOf.set(q, v); }; // (a reading that is not taken leaves nothing behind, also when time is up)
        from = workOf(kernel);
        if (!isTooLong(why) && !spent()) for await (const other of variants(kept, step, wait.ids, label, why)) {
          if (spent()) { back(); break; }
          const d = await against(other, label, step);
          if (!d.same) { back(); continue; }
          const had = new Set(kept.map((f) => f.id));
          step.features.push(...other.filter((f) => !had.has(f.id)).map((f) => f.id as string));
          for (const f of other) { all.set(f.id as string, f); const i = imp.part.features.findIndex((x) => x.id === f.id); if (i >= 0) imp.part.features[i] = f; }
          kept = other; why = '';
          for (const f of other) if (f.suppressed && step.features.includes(f.id as string)) say(step, 'noEffect', `${step.fc} takes nothing away from the body; it is kept in the history, switched off`);
          break;
        }
        others += workOf(kernel) - from;
        if (why) forget();
        if (off.length && !why) { // read in the way that is right, they may stand on their faces after all
          for (const u of off) await attach([u.rq], u.step, label);
          if (undo.length && !(await against(kept, label, step)).same) for (const u of detach()) fixed(u.rq, 'on its face the body does not come out as stored');
          undo = [];
        } else for (const u of off) fixed(u.rq, 'its step is not rebuilt');
      }
    } else if (!why) continue;
    if (!why) { open.set(label, { ids: new Set(), steps: [] }); continue; }
    // the stored shape stands in for the step, and for the direct tools it takes in
    if (!step.held) say(step, 'stepDiffers', isTooLong(why) ? `${step.fc} is not rebuilt: ${why}; its stored shape is used instead` : `${step.fc} does not come out as FreeCAD stored it (${why}); its stored shape is used instead`);
    // (a tool that was proven on its own goes with the feature that put it to the body)
    const tools = toolsOf((f) => wait.ids.has(f.id as string));
    kept = without(tools, kept.filter((f) => !wait.ids.has(f.id as string)));
    const before = kept.some((f) => bodyOf.get(f.id as string) === label && (f.op || f.type === 'importStep')), id = nextId(label);
    const got = step.shape ? await shapes.feature(imp.part, step.shape, { id, name: step.fc, place: step.place }) : { why: 'the file holds no shape for it' };
    step.features = [];
    step.held = why;
    for (const s of [...wait.steps, ...(tools.size ? steps.filter((x) => tools.has(x.body ?? '')) : [])]) if (s !== step) { s.features = []; s.held = `it went into ${step.fc}`; }
    open.set(label, { ids: new Set(), steps: [] });
    if (isWhy(got)) { plan.beside.delete(label); say(step, 'notHeld', `the stored shape of ${step.fc} cannot be used: ${got.why}`); continue; }
    if (before) {
      const d: Feat = { type: 'deleteBody', id: nextId(label), mode: 'delete', bodies: [] };
      await solidsOf(kept, label, d);
      kept.push(d); step.features.push(d.id as string);
    }
    plan.beside.delete(label);
    kept.push(got.feature); step.features.push(id);
    mend();
  }
  /** Body `label` as it is in the whole part. One that has no name there is what is left when the others are taken away. */
  async function inWhole(feats: Feat[], label: string, end: FcStep): ReturnType<StoredShapes['sameSolid']> {
    const part = await seal(feats), name = names.get(label) ?? label, c = await shapes.sameSolid(part, end.shape!, { place: end.place, bodies: [name, ...(plan!.beside.get(label) ?? []).map((l) => names.get(l) ?? l)] });
    if (!/^the part has no body/.test(c.diff)) return c;
    const eaten = new Set(feats.filter((f) => f.type === 'combine').map((f) => bodyOf.get(`${f.id as string}.tool`)!).flatMap((l) => [l, ...(plan!.beside.get(l) ?? [])]));
    const rest = labelsOf(plan!, feats).filter((l) => l !== label && !eaten.has(l) && !plan!.beside.get(label)?.includes(l)).map((l) => ({ body: names.get(l) ?? l }));
    const d = rest.length ? await shapes.sameSolid({ ...part, features: [...part.features, { type: 'deleteBody', id: 'Frest', mode: 'delete', bodies: rest }] }, end.shape!, { place: end.place }) : c;
    return /^Frest/.test(d.diff) ? c : d;
  }
  /** Each body was compared on its own; in the whole part one may still come out different. That one is held, the others keep their history. */
  async function together(): Promise<void> {
    const ends = new Map<string, FcStep>(), eaten = new Set(kept.filter((f) => f.type === 'combine').map((f) => bodyOf.get(`${f.id as string}.tool`)!));
    for (const s of steps) if (/^it went into /.test(s.held ?? '')) ends.delete(s.body ?? ''); else if (s.shape && !s.tool && !eaten.has(s.body ?? '')) ends.set(s.body ?? '', s);
    if (ends.size < 2) return;
    const list = [...ends.values()].map((s) => ({ file: s.shape!, place: s.place }));
    for (let round = 0; round < 3; round++) {
      if ((await shapes.sameAll(await seal(kept), list)).same) return;
      // the copies of a pattern join whatever they touch: a body with one is made before there is anything else
      if (!round) for (const label of [...ends.keys()].slice(1)) {
        if (!kept.some((f) => /pattern$|^mirror$/.test(f.type as string) && bodyOf.get(f.id as string) === label)) continue;
        const fam = family(label, kept), need = new Set(closure(kept, kept.filter((f) => fam.has(bodyOf.get(f.id as string)!)).map((f) => f.id as string)).map((f) => f.id)), first = [...kept.filter((f) => need.has(f.id)), ...kept.filter((f) => !need.has(f.id))];
        if ((await shapes.sameAll(await seal(first), list)).same) { kept = first; return; }
      }
      if (!round) {
        const was = new Map(bodyOf), called = new Map(names);
        let now = kept;
        const added = new Map<string, string[]>();
        for (const label of ends.keys()) {
          if (spent()) break;
          const next = await ownTools(now, label);
          if (!next) continue;
          now = next.feats;
          for (const [p, ids] of next.added) added.set(p, ids);
          if (!(await shapes.sameAll(await seal(now), list)).same) continue;
          for (const s of steps) { const more = s.features.flatMap((id) => added.get(id) ?? []); s.features.push(...more); if (more.length) say(s, 'patternOnItsOwn', `${s.fc} touches another body: its copies are made on their own and then put to its body; a change of what it repeats has to be made in both places`); }
          kept = now;
          return;
        }
        for (const [m, old] of [[bodyOf, was], [names, called]] as const) { m.clear(); for (const [q, v] of old) m.set(q, v); }
      }
      if (await holdOdd(ends)) continue;
      // which body is wrong cannot be told when two have become one: of the bodies with a pattern only the first keeps its history
      const patterned = [...ends.keys()].filter((label) => kept.some((f) => /pattern$|^mirror$/.test(f.type as string) && bodyOf.get(f.id as string) === label));
      if (patterned.length < 2 || !(await holdOdd(ends, new Set(patterned.slice(1))))) return;
    }
  }
  /** What the document shows is the shape of each object: when a body was saved with another one than its last step has, it is held, the others keep their history. */
  async function settle(): Promise<void> {
    const list = finals.filter((f) => plan!.shown?.has(f.object));
    if (finals.length < 2 || list.length < finals.length || (await shapes.sameAll(await seal(kept), finals)).same) return;
    for (const f of list) {
      const label = plan!.shown!.get(f.object)!, mine = steps.filter((s) => s.body === label), end = mine.at(-1);
      if (!end) continue;
      const c = await inWhole(kept, label, { ...end, shape: f.file, place: f.place });
      if (c.same || /^it cannot be checked|^the part has no body/.test(c.diff)) continue;
      await instead(label, end, f.file, f.place, `the file shows ${names.get(label)} with another shape than its last step has (${c.diff}): it was saved before it was computed again`);
    }
    mend();
  }
  /** The stored shape `file` in place of all of body `label`. */
  async function instead(label: string, end: FcStep, file: string, place: FcStep['place'], why: string): Promise<boolean> {
    const mine = steps.filter((s) => s.body === label), id = nextId(label), got = await shapes.feature(imp.part, file, { id, name: end.fc, place });
    if (isWhy(got)) return false;
    const fam = new Set([label, ...(plan!.beside.get(label) ?? [])]), own = new Set(kept.filter((f) => fam.has(bodyOf.get(f.id as string)!)).map((f) => f.id)), at = Math.max(0, kept.findIndex((f) => own.has(f.id)));
    const tools = toolsOf((f) => own.has(f.id)), left = without(tools, kept.filter((f) => !own.has(f.id))), first = kept.slice(at).find((f) => left.includes(f)); // (its tools would stay beside it)
    kept = left;
    kept.splice(first ? kept.indexOf(first) : kept.length, 0, got.feature);
    plan!.beside.delete(label);
    for (const s of [...mine, ...steps.filter((x) => tools.has(x.body ?? '') && x.body !== label)]) { s.features = s === end ? [id] : []; s.held = s === end ? why : `it went into ${end.fc}`; }
    say(end, 'stepDiffers', `${end.fc}: ${why}; its stored shape is used instead`);
    return true;
  }
  async function holdOdd(ends: Map<string, FcStep>, these?: Set<string>): Promise<boolean> {
    let some = false;
    for (const [label, end] of ends) {
      const mine = steps.filter((s) => s.body === label);
      if (mine.every((s) => s.held)) continue;
      if (these && !these.has(label)) continue;
      const c = await inWhole(kept, label, end);
      if (!these && (c.same || /^it cannot be checked|^the part has no body/.test(c.diff))) continue;
      some = true;
      await instead(label, end, end.shape!, end.place, these ? 'the copies of its pattern join another body they touch' : `next to the other bodies it does not come out as FreeCAD stored it (${c.diff})`);
    }
    mend();
    return some;
  }
  stopClock(kernel); // (what is left are checks of proven steps)
  from = workOf(kernel);
  await together();
  await settle();
  const have = new Set(kept.map((f) => f.id as string));
  for (const s of steps) s.features = s.features.filter((id) => have.has(id));
  const doneBy = (s: FcStep): string[] => (s.features.length ? s.features : s.held ? [] : [...new Set((s.from?.some((x) => x.tool) ? s.from.filter((x) => x.tool) : s.from ?? []).flatMap(doneBy))]);
  for (const s of steps) if (!s.features.length && !s.held) s.features = doneBy(s);
  imp.part = Object.assign(imp.part, await seal(kept));
  imp.steps = steps;
  imp.edgeRequests = []; imp.faceRequests = [];
  return imp;
}
