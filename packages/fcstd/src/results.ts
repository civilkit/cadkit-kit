// Which objects of a FreeCAD document are its results: the shapes a person sees when the file is opened. A result has a stored shape and is not
// inside a Body (the Body stands for its features). When the file says what was visible, every visible one is a result, also one that another is
// made from (the original of a mirror image, a base that was shown again); what is in a hidden container is not visible. Only when it lies inside
// a visible result that was made from it, it is not one more: `StoredShapes.contains` tells. When nothing is visible, those count that no other
// geometry is made from. No kernel here.
import { type Obj, hollow, kindOf, parseObjects } from './fcdoc';

export interface ResultObject {
  object: string; label: string; kind: 'body' | 'part';
  /** the member of the archive that holds its shape */
  shape: string;
  /** where its container (App::Part) stands in the document, 3 x 4 rows; absent when it stands at the origin */
  place?: number[];
  /** its own Placement, 3 x 4 rows, when it has one: the stored shape includes it, unless `inside` */
  own?: number[];
  /** a Body without a shape of its own: `shape` is that of a feature in it, which does not include the Placement of the Body */
  inside?: true;
  /** other results in the list that it is made from, step by step: one that lies inside it is no result of its own */
  madeFrom?: string[];
}

/** Properties that point at another object without using up its shape. */
export const NOT_MADE_FROM = new Set(['Support', 'AttachmentSupport', 'ExternalGeometry', 'Tip', 'Origin', 'OriginFeatures', '_Body', 'ReferenceAxis', 'UpToFace', 'UpToShape', 'NeutralPlane', 'PullDirection', 'Plane', 'Group', 'Material', 'Views', 'SuppressedShape', 'Exports']);
const PROFILE = /^(Sketcher::|Part::Part2DObject|PartDesign::(Plane|Line|Point|CoordinateSystem|ShapeBinder|SubShapeBinder)$|Part::(Line|Circle|Ellipse|Polygon|Plane|Vertex|RegularPolygon|Helix|Spiral|Datum\w*|LocalCoordinateSystem)$)/;
export const isGeometry = (o: Obj): boolean => /^(Part|PartDesign)::/.test(o.type) && !PROFILE.test(o.type);

/** The objects a link property names. */
export function linksOf(p: Element | undefined): string[] {
  const out: string[] = [];
  for (const e of Array.from(p?.querySelectorAll('Link, LinkSub, XLink, XLinkSub') ?? [])) {
    const x = e.tagName.startsWith('X') ? (e.getAttribute('file') ? '' : e.getAttribute('name')) : e.tagName === 'Link' ? e.getAttribute('obj') ?? e.getAttribute('value') : e.getAttribute('value');
    if (x) out.push(x);
  }
  return out;
}
const attr = (o: Obj, k: string) => o.props.get(k)?.firstElementChild ?? null;
const fileOf = (o: Obj): string => attr(o, 'Shape')?.getAttribute('file') ?? '';

type M = number[];
const IDENT: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const timesM = (a: M, b: M): M => [0, 1, 2].flatMap((i) => [0, 1, 2, 3].map((j) => a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0)));
export const backM = (m: M): M => { const t = (i: number) => -(m[i] * m[3] + m[4 + i] * m[7] + m[8 + i] * m[11]); return [m[0], m[4], m[8], t(0), m[1], m[5], m[9], t(1), m[2], m[6], m[10], t(2)]; };
const still = (m: M) => m.every((v, i) => Math.abs(v - IDENT[i]) < 1e-9);
/** A Placement property as 3 x 4 rows. */
export function placeOf(o: Obj | undefined, k = 'Placement'): M {
  const e = o ? attr(o, k) : null, n = (a: string, d = 0) => { const v = Number(e?.getAttribute(a) ?? d); return Number.isFinite(v) ? v : d; };
  let [x, y, z, w] = [n('Q0'), n('Q1'), n('Q2'), n('Q3', 1)];
  const len = Math.hypot(x, y, z, w) || 1; x /= len; y /= len; z /= len; w /= len;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), n('Px'), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), n('Py'), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), n('Pz')];
}

/** What was visible when the file was saved (`GuiDocument.xml`); empty when the file does not say. */
export function visibleOf(gui: string | null | undefined): Map<string, boolean> {
  const out = new Map<string, boolean>();
  // read as text: some of these files are not well-formed, and nothing else in them is needed
  for (const m of (gui ?? '').matchAll(/<ViewProvider\s[^>]*?name="([^"]+)"[\s\S]*?<\/ViewProvider>/g)) {
    const v = /<Property name="Visibility"[^>]*>\s*<Bool value="(true|false)"/.exec(m[0]);
    if (v) out.set(m[1], v[1] === 'true');
  }
  return out;
}

/** Where the stored shape of a result stands in the document. */
export const shapePlace = (r: ResultObject): number[] | undefined => (r.inside && r.own ? timesM(r.place ?? IDENT, r.own) : r.place);

const groupOf = (b: Obj) => linksOf(b.props.get('Group') ?? b.props.get('Model'));

/** What switches off all that is in it; a plain group does not: there each object's own mark counts. */
const CONTAINER = /^(App::Part|PartDesign::Body|Assembly::AssemblyObject)$/;
const HOLDER = /^(App::(Part|DocumentObjectGroup\w*)|PartDesign::(Body|Boolean)|Assembly::AssemblyObject)$/;
/** Is one of the containers around an object, however far up, switched off? */
function hiddenIn(objs: Map<string, Obj>, vis: Map<string, boolean>, name: string): boolean {
  const seen = new Set([name]), go = [name];
  while (go.length) {
    const n = go.pop()!;
    for (const o of objs.values()) if (HOLDER.test(o.type) && !seen.has(o.name) && groupOf(o).includes(n)) {
      if (CONTAINER.test(o.type) && vis.get(o.name) === false) return true;
      seen.add(o.name); go.push(o.name);
    }
  }
  return false;
}
/** What links that are seen show: the object a link is of, also when a container around that is switched off; of a container or a group what is in it and switched on. */
function shownByLinks(objs: Map<string, Obj>, vis: Map<string, boolean>): Set<string> {
  const out = new Set<string>(), go = [...objs.values()].filter((o) => o.type.startsWith('App::Link') && vis.get(o.name) && !hiddenIn(objs, vis, o.name)).map((o) => o.name), done = new Set(go);
  while (go.length) {
    const o = objs.get(go.pop()!)!;
    for (const n of o.type.startsWith('App::Link') ? linksOf(o.props.get('LinkedObject')) : HOLDER.test(o.type) && o.type !== 'PartDesign::Body' ? groupOf(o).filter((m) => vis.get(m)) : []) {
      out.add(n);
      if (objs.has(n) && !done.has(n)) { done.add(n); go.push(n); }
    }
  }
  return out;
}

/** `hasSolid` says whether a stored shape holds a solid (an object without one is no result). */
export function resultObjects(xml: string, gui: string | null | undefined, hasSolid: (file: string) => boolean): ResultObject[] {
  let doc: Document;
  try { doc = new DOMParser().parseFromString(xml, 'text/xml'); } catch { return []; }
  const objs = parseObjects(doc), list = [...objs.values()];
  const inBody = new Map<string, string>(), container = new Map<string, string>();
  for (const o of list) {
    if (o.type === 'PartDesign::Body') for (const m of groupOf(o)) inBody.set(m, o.name);
    else if (o.type === 'App::Part') for (const m of linksOf(o.props.get('Group'))) container.set(m, o.name);
  }
  // inside an App::Part a plain group holds members of its own
  for (const o of list) if (/^App::DocumentObjectGroup/.test(o.type)) for (const m of linksOf(o.props.get('Group'))) if (!container.has(m)) container.set(m, o.name);
  // (a Body may have been saved without a shape of its own, and without a Tip: what is seen is its last feature)
  const shapeOf = (o: Obj): string => {
    const tip = linksOf(o.props.get('Tip'))[0], from = [o, ...(o.type !== 'PartDesign::Body' ? [] : tip ? [tip] : groupOf(o).reverse()).map((n) => objs.get(n)).filter((x) => x && isGeometry(x))];
    return from.map((x) => fileOf(x!)).find((f) => f && hasSolid(f)) ?? '';
  };
  const from = new Map<string, Set<string>>(), use = (o: Obj, l: string) => { if (l !== o.name) from.set(o.name, (from.get(o.name) ?? new Set()).add(l)); };
  for (const o of list) {
    // (what holds no solid itself, like the list of holes of a drilling operation, does not take the place of the solid it points at)
    if (!isGeometry(o) || !shapeOf(o)) continue;
    for (const [k, p] of o.props) if ((!NOT_MADE_FROM.has(k) && k !== 'Objects') || (k === 'Objects' && (o.type.startsWith('Part::Compound') || (kindOf(o) === 'FeatureConnect' && !!hollow(objs, o))))) for (const l of linksOf(p)) use(o, l);
    // before 0.17 a feature stands on the solid its sketch is attached to
    if (o.type.startsWith('PartDesign::') && !inBody.has(o.name)) for (const k of ['Sketch', 'Profile']) for (const s of linksOf(o.props.get(k))) for (const q of ['Support', 'AttachmentSupport']) for (const l of linksOf(objs.get(s)?.props.get(q))) use(o, l);
  }
  const used = new Set([...from.values()].flatMap((x) => [...x]));
  const all: ResultObject[] = [], inner: ResultObject[] = [];
  for (const o of list) {
    if (!isGeometry(o) || inBody.has(o.name)) continue;
    const shape = shapeOf(o);
    if (!shape) continue;
    let at = IDENT;
    for (let c = container.get(o.name), n = 0; c && n < 50; c = container.get(c), n++) if (objs.get(c)?.type === 'App::Part') at = timesM(placeOf(objs.get(c)), at);
    const own = placeOf(o);
    (used.has(o.name) ? inner : all).push({ object: o.name, label: attr(o, 'Label')?.getAttribute('value') || o.name, kind: o.type === 'PartDesign::Body' ? 'body' : 'part', shape, ...(still(at) ? {} : { place: at }), ...(still(own) ? {} : { own }), ...(shape === fileOf(o) ? {} : { inside: true as const }) });
  }
  const vis = visibleOf(gui), seen = [...all, ...inner].filter((r) => vis.get(r.object) && !hiddenIn(objs, vis, r.object)), linked = shownByLinks(objs, vis);
  for (const r of [...all, ...inner]) if (vis.get(r.object) && linked.has(r.object) && !seen.includes(r)) seen.push(r);
  if (!seen.length) return all;
  // what each was made from, on through what holds a shape, Bodies and links to objects
  const next = (n: string): string[] => {
    const o = objs.get(n);
    if (!o || !(fileOf(o) || o.type === 'PartDesign::Body' || o.type.startsWith('App::Link'))) return [];
    return [...(from.get(n) ?? []), ...(o.type === 'PartDesign::Body' ? [...groupOf(o), ...linksOf(o.props.get('Tip'))] : from.has(n) ? [] : [...o.props].flatMap(([k, p]) => (NOT_MADE_FROM.has(k) ? [] : linksOf(p))))];
  };
  const names = new Set(seen.map((r) => r.object)), below = new Map<string, Set<string>>();
  for (const r of seen) { const out = new Set<string>(), go = [r.object]; while (go.length) for (const l of next(go.pop()!)) if (!out.has(l)) { out.add(l); go.push(l); } below.set(r.object, out); }
  return seen.map((r) => {
    const of = [...below.get(r.object)!].filter((n) => n !== r.object && names.has(n) && !below.get(n)!.has(r.object));
    return of.length ? { ...r, madeFrom: of } : r;
  });
}

/** The results without those that another one is made from: what can be said without a kernel. */
export const lastOnes = (list: ResultObject[]): ResultObject[] => { const used = new Set(list.flatMap((r) => r.madeFrom ?? [])); return list.filter((r) => !used.has(r.object)); };
