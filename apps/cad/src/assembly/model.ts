// Assembly logic without DOM or kernel: which component a face or edge name belongs to, the component rows, the operations that
// insert / place / delete components, the bill of materials and the exploded-view offsets.
import { alignedText, csvText } from '../tableText';
import type { EditOp } from '@ck/session';
import { dependents } from '../treeActions';
import { densityOf } from '../inspect/mass';

export type V3 = [number, number, number];
type Feat = { id: string; type: string; name?: string; suppressed?: boolean; fixed?: boolean; [k: string]: unknown };
export interface DocLike { features: Feat[]; material?: string }

// ---- names -> components --------------------------------------------------------------------------------------------------
// A face of an inserted part is `<face name in the part>@<insert id>.1` ("F2.S.e12@F2.1"); pattern copies add `@<pattern id>.<k>` after it
// ("F4.C0@F6.1@F12.1"); faces of a pattern nested in the part keep their suffix in front ("F8.S.h1@F9.1@F1.1"). Edge keys join face names with `|`.

const SUFFIX = /@(F\d+)\.(\d+)/g;

/** The insert ids a face / edge name carries, in order of appearance. */
export function suffixIds(name: string): string[] {
  const first = name.split('|')[0].replace(/#\d+$/, '');
  return [...first.matchAll(SUFFIX)].map((m) => m[1]);
}

/** The component (insertPart feature id) that owns a face or edge name, or null for the root part. The last suffix naming an insertPart wins. */
export function componentOfName(name: string, inserts: ReadonlySet<string>): string | null {
  const ids = suffixIds(name);
  for (let i = ids.length - 1; i >= 0; i--) if (inserts.has(ids[i])) return ids[i];
  return null;
}

/** The component and the instance key of a name: the component id for the part itself, `F6@F12.1` for its first copy in pattern F12. */
export function instanceOfName(name: string, inserts: ReadonlySet<string>): { comp: string; key: string } | null {
  const first = name.split('|')[0].replace(/#\d+$/, '');
  const toks = [...first.matchAll(SUFFIX)].map((m) => ({ id: m[1], text: m[0] }));
  for (let i = toks.length - 1; i >= 0; i--) {
    if (inserts.has(toks[i].id)) return { comp: toks[i].id, key: toks[i].id + toks.slice(i + 1).map((x) => x.text).join('') };
  }
  return null;
}

export const insertIds = (doc: DocLike): Set<string> => new Set(doc.features.filter((f) => f.type === 'insertPart').map((f) => f.id));
export const namer = (doc: DocLike | null): ((n: string) => string | null) => { const s = doc ? insertIds(doc) : new Set<string>(); return (n) => componentOfName(n, s); };

// ---- component rows ---------------------------------------------------------------------------------------------------------

export interface ComponentRow {
  id: string; name: string; partName: string; suppressed: boolean; fixed: boolean;
  /** where the part came from (a sample id or a file name), '' when unknown */
  source: string;
  dx: number; dy: number; dz: number; axis: 'x' | 'y' | 'z' | null; angle: number;
  /** the kernel's remaining degrees of freedom (null before a rebuild reported it) */
  dof: number | null;
}

const axisOf = (v: unknown): 'x' | 'y' | 'z' | null => { const a = (v as { axis?: unknown } | null | undefined)?.axis; return a === 'x' || a === 'y' || a === 'z' ? a : null; };
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function componentRows(doc: DocLike | null, dof: ReadonlyMap<string, number> = new Map()): ComponentRow[] {
  if (!doc) return [];
  return doc.features.filter((f) => f.type === 'insertPart').map((f) => ({
    id: f.id, name: f.name ?? f.id, partName: String((f.part as { name?: string } | undefined)?.name ?? ''), suppressed: f.suppressed === true, fixed: f.fixed === true, source: typeof f.source === 'string' ? f.source : '',
    dx: num(f.dx), dy: num(f.dy), dz: num(f.dz), axis: axisOf(f.axis), angle: num(f.angle, 0), dof: dof.get(f.id) ?? null,
  }));
}

export interface Placement { dx: number; dy: number; dz: number; axis: 'x' | 'y' | 'z' | null; angle: number }
export const NO_PLACEMENT: Placement = { dx: 0, dy: 0, dz: 0, axis: null, angle: 90 };

/** The insertPart feature for a part document. The part is kept in the feature (a component is its own body, also where it touches). */
export function insertFeature(part: Record<string, unknown>, p: Placement, o: { name?: string; source?: string; fixed?: boolean; /** the assembly it goes into: gives it its BOM item number */ doc?: DocLike | null } = {}): Record<string, unknown> {
  const f: Record<string, unknown> = { type: 'insertPart', name: o.name ?? String(part.name ?? 'Part'), part };
  if (o.source) f.source = o.source;
  if (p.dx) f.dx = p.dx; if (p.dy) f.dy = p.dy; if (p.dz) f.dz = p.dz;
  if (p.axis && p.angle) { f.axis = { kind: 'axis', axis: p.axis }; f.angle = p.angle; }
  if (o.fixed) f.fixed = true;
  if (o.doc) f.bomNo = bomNoFor(o.doc, part);
  return f;
}

/**
 * The operations that bring component `id` up to date with `fresh`, the part as it is stored now. The component's placement, name, fixed
 * and suppressed flags stay (only `part` is replaced), and so does its material when the new part names none (a refreshed part does not
 * lose the look the assembly showed). Empty `ops` when nothing differs.
 */
export function refreshOps(doc: DocLike, id: string, fresh: Record<string, unknown>): { ops: EditOp[]; changed: boolean } {
  const f = doc.features.find((x) => x.id === id && x.type === 'insertPart');
  const old = f?.part as Record<string, unknown> | undefined;
  if (!f || !old) return { ops: [], changed: false };
  const next: Record<string, unknown> = { ...fresh };
  if ((next.material === undefined || next.material === '') && typeof old.material === 'string' && old.material) next.material = old.material;
  if (JSON.stringify(canon(old)) === JSON.stringify(canon(next))) return { ops: [], changed: false };
  return { ops: [{ op: 'set', id, path: 'part', value: next }], changed: true };
}

/** Key order must not make two equal parts differ. */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canon(x)]));
  return v;
}

/** Operations that set the placement of an inserted part (only what differs from `old`). */
export function placementOps(id: string, old: ComponentRow, p: Placement): EditOp[] {
  const ops: EditOp[] = [];
  const set = (path: string, value: unknown) => ops.push({ op: 'set', id, path, value });
  if (p.dx !== old.dx) set('dx', p.dx);
  if (p.dy !== old.dy) set('dy', p.dy);
  if (p.dz !== old.dz) set('dz', p.dz);
  if (p.axis !== old.axis || p.angle !== old.angle) {
    if (p.axis && p.angle) { set('axis', { kind: 'axis', axis: p.axis }); set('angle', p.angle); }
    else if (old.axis) { set('angle', 0); }
  }
  return ops;
}

/** The component (insertPart feature id) a mate reference belongs to: a face name (`F2.C1@I1.1`) or a connector ref (`{ kind: 'connector', id, component }`). */
export function componentOfMateRef(v: unknown, inserts: ReadonlySet<string>): string | null {
  if (typeof v === 'string') return componentOfName(v, inserts);
  if (v && typeof v === 'object' && (v as { kind?: unknown }).kind === 'connector') {
    const comp = (v as { component?: unknown }).component;
    return typeof comp === 'string' && inserts.has(comp) ? comp : null;
  }
  return null;
}

/** Mates and component patterns that name a face or connector of component `id`. */
export function dependentsOfComponent(doc: DocLike, id: string): string[] {
  const ins = insertIds(doc);
  const owns = (v: unknown): boolean => componentOfMateRef(v, ins) === id;
  const out: string[] = [];
  for (const f of doc.features) {
    if (f.type === 'mate' && (owns(f.a) || owns(f.b) || owns(f.a2) || owns(f.b2) || owns(f.c) || owns(f.d))) out.push(f.id);
    else if (f.type === 'cpattern' || f.type === 'lpattern') {
      const bodies = Array.isArray(f.bodies) ? (f.bodies as Array<{ face?: unknown }>) : [];
      if (bodies.length && bodies.some((b) => owns(b.face))) out.push(f.id);
    }
  }
  return out;
}

/** Ops that delete a component with the mates and patterns that name it. */
export function deleteComponentOps(doc: DocLike, id: string): EditOp[] {
  const gone = [...dependentsOfComponent(doc, id), id];
  return [...pinBomNos(doc, new Set(gone)), ...removeOps(doc, gone)];
}

/** Remove ops, one feature each. The session takes an embedded part's own ids for references to the assembly's (before kernel 51c7c333),
 *  so a feature whose real users all go too is removed with `detach`; one that something else uses is left for the session to refuse. */
function removeOps(doc: DocLike, ids: readonly string[]): EditOp[] {
  const users = dependents(doc.features);
  const gone = new Set(ids);
  return ids.map((id) => ({ op: 'remove' as const, id, ...((users.get(id) ?? []).every((u) => gone.has(u)) ? { detach: true } : {}) }));
}

/** The mover of a mate, as the kernel picks it: the component of `a` unless it is fixed. */
export function mateComponents(doc: DocLike, f: Feat): string[] {
  const ins = insertIds(doc);
  return ['a', 'b', 'c'].map((k) => componentOfMateRef(f[k], ins)).filter((x): x is string => !!x);
}

// ---- mate connectors ------------------------------------------------------------------------------------------------------

export interface ConnectorOption {
  /** Encoded value for dropdowns: `<componentId>:<connectorId>` or `:<connectorId>` for an assembly-level connector. */
  key: string;
  id: string;
  name: string;
  component?: string;
  componentName?: string;
}

type ComponentLike = { id: string; connectors?: ReadonlyArray<readonly [string, { name?: string }]> };

/** All available mate connectors in an assembly: per-component connectors (from kernel evaluation and/or embedded part features) plus top-level assembly connectors. */
export function availableConnectors(doc: DocLike | null, components?: readonly ComponentLike[]): ConnectorOption[] {
  if (!doc) return [];
  const out: ConnectorOption[] = [];
  const seen = new Set<string>();
  const byComp = new Map<string, ComponentLike>((components ?? []).map((c) => [c.id, c]));
  const add = (id: string, name: string, component?: string, componentName?: string) => {
    const key = `${component ?? ''}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, id, name: name || id, ...(component ? { component, componentName } : {}) });
  };
  for (const f of doc.features) {
    if (f.type === 'insertPart' && f.suppressed !== true) {
      const compName = f.name ?? f.id;
      const evalComp = byComp.get(f.id);
      for (const entry of evalComp?.connectors ?? []) {
        if (Array.isArray(entry) && typeof entry[0] === 'string') {
          add(entry[0], typeof entry[1]?.name === 'string' && entry[1].name ? entry[1].name : entry[0], f.id, compName);
        }
      }
      const partFeats = (f.part as { features?: Feat[] } | undefined)?.features;
      if (Array.isArray(partFeats)) {
        for (const pf of partFeats) {
          if (pf && pf.type === 'connector' && pf.suppressed !== true && typeof pf.id === 'string') {
            add(pf.id, typeof pf.name === 'string' && pf.name ? pf.name : pf.id, f.id, compName);
          }
        }
      }
    }
  }
  for (const f of doc.features) {
    if (f.type === 'connector' && f.suppressed !== true) {
      add(f.id, typeof f.name === 'string' && f.name ? f.name : f.id);
    }
  }
  return out;
}

// ---- bill of materials ----------------------------------------------------------------------------------------------------

/** The names of the components shown only as far as their part builds (`partial: true` in the regen's components), in tree order:
 *  exports, mass and the parts list then cover less than the parts would, so they warn. */
export function partialNames(doc: DocLike | null, comps: ReadonlyArray<{ id: string; partial?: boolean }> | null | undefined): string[] {
  const ids = new Set((comps ?? []).filter((c) => c.partial === true).map((c) => c.id));
  if (!ids.size) return [];
  const named = (doc?.features ?? []).filter((f) => ids.has(f.id)).map((f) => String(f.name ?? (f.part as { name?: string } | undefined)?.name ?? f.id));
  return named.length ? named : [...ids];
}

export interface BomItem { no: number; part: string; qty: number; components: string[]; massEach: number | null; massTotal: number | null; material: string }

const partKey = (p: unknown): string => JSON.stringify(p ?? null);

/** Items by part: the same inserted part (same document) is one item with a quantity; suppressed components are left out; the copies a
 *  component pattern makes count too. `volumeOf` gives a part's volume (mm3, unit density) once the kernel measured it. */
export function bomItems(doc: DocLike | null, volumeOf: (part: unknown) => number | null): BomItem[] {
  if (!doc) return [];
  const items: BomItem[] = [];
  const byKey = new Map<string, BomItem>();
  const byComp = new Map<string, BomItem>();
  for (const f of doc.features) {
    if (f.type !== 'insertPart' || f.suppressed === true || !f.part) continue;
    const key = partKey(f.part);
    let it = byKey.get(key);
    if (!it) {
      const part = f.part as { name?: string; material?: string };
      const dens = densityOf(part.material);
      const vol = volumeOf(f.part);
      const massEach = vol !== null && dens !== null ? vol * dens / 1000 : null;
      it = { no: 0, part: String(part.name ?? f.name ?? f.id), qty: 0, components: [], massEach, massTotal: null, material: String(part.material ?? '') };
      byKey.set(key, it); items.push(it);
    }
    it.qty += 1; it.components.push(f.id); byComp.set(f.id, it);
  }
  numberItems(doc, items);
  const ins = insertIds(doc);
  for (const f of doc.features) {
    if (f.type !== 'cpattern' || f.suppressed === true) continue;
    const bodies = Array.isArray(f.bodies) ? (f.bodies as Array<{ face?: string }>) : [];
    const extra = Math.max(0, Math.round(num(f.count, 1)) - 1);
    const seen = new Set<string>();
    for (const b of bodies) {
      const c = b.face ? componentOfName(b.face, ins) : null;
      if (c && !seen.has(c) && byComp.has(c)) { seen.add(c); byComp.get(c)!.qty += extra; }
    }
  }
  for (const it of items) it.massTotal = it.massEach === null ? null : it.massEach * it.qty;
  return items.sort((a, b) => a.no - b.no);
}

/** The item number stored on a component, so it stays when other parts come and go. */
type Numbered = { bomNo?: unknown } | undefined;
const storedNo = (f: Numbered): number | null => (typeof f?.bomNo === 'number' && Number.isInteger(f.bomNo) && f.bomNo > 0 ? f.bomNo : null);

/** Stored numbers first (one item per number); the rest take the free numbers in the order the parts were inserted. */
function numberItems(doc: DocLike, items: BomItem[]): void {
  const byId = new Map(doc.features.map((f) => [f.id, f]));
  const taken = new Set<number>();
  for (const it of items) {
    const n = it.components.map((c) => storedNo(byId.get(c) as Numbered)).find((v): v is number => v !== null && !taken.has(v));
    if (n !== undefined) { it.no = n; taken.add(n); }
  }
  let next = 0;
  for (const it of items) if (!it.no) { do next++; while (taken.has(next)); it.no = next; }
}

/** The number for a part about to be inserted: that of the same part if the assembly has it, else one no component holds. */
function bomNoFor(doc: DocLike, part: unknown): number {
  const items = bomItems(doc, () => null);
  const key = partKey(part);
  const same = items.find((it) => doc.features.some((f) => f.id === it.components[0] && partKey(f.part) === key));
  return same?.no ?? Math.max(0, ...items.map((i) => i.no), ...doc.features.map((f) => storedNo(f as Numbered) ?? 0)) + 1;
}

/** Before a delete: store the number of every component that would otherwise be renumbered (assemblies made before numbers were kept). */
function pinBomNos(doc: DocLike, gone: ReadonlySet<string>): EditOp[] {
  const numbers = (d: DocLike) => new Map(bomItems(d, () => null).flatMap((i) => i.components.map((c) => [c, i.no] as const)));
  const before = numbers(doc);
  const after = numbers({ ...doc, features: doc.features.filter((f) => !gone.has(f.id)) });
  return doc.features.filter((f) => after.has(f.id) && after.get(f.id) !== before.get(f.id)).map((f) => ({ op: 'set' as const, id: f.id, path: 'bomNo', value: before.get(f.id)! }));
}

export const bomTotal = (items: BomItem[]): number | null => (items.length && items.every((i) => i.massTotal !== null) ? items.reduce((s, i) => s + (i.massTotal ?? 0), 0) : null);

const fix = (g: number | null): string => (g === null ? '' : String(+g.toPrecision(6)));

/** The BOM rows: No., Part, Qty, Material, Mass each, Mass total, then a Total row. */
function bomRows(items: BomItem[], totalLabel: string): Array<Array<string | number>> {
  return [
    ...items.map((i) => [i.no, i.part, i.qty, i.material, fix(i.massEach), fix(i.massTotal)]),
    ['', totalLabel, items.reduce((s, i) => s + i.qty, 0), '', '', fix(bomTotal(items))],
  ];
}

const BOM_HEAD = ['No.', 'Part', 'Qty', 'Material', 'Mass each (g)', 'Mass total (g)'];

/** The BOM as CSV (RFC 4180, CR LF line ends, text cells safe from spreadsheet formulas): No., Part, Qty, Material, Mass each (g), Mass total (g), and a Total row. */
export function bomCsv(items: BomItem[], head = BOM_HEAD, totalLabel = 'Total'): string {
  return csvText([head, ...bomRows(items, totalLabel)]);
}

/** The BOM as aligned plain text for an e-mail: the same columns as the CSV. */
export function bomText(items: BomItem[], head = BOM_HEAD, totalLabel = 'Total'): string {
  return alignedText(head, bomRows(items, totalLabel));
}

// ---- exploded view ---------------------------------------------------------------------------------------------------------

export type ExplodeDir = 'auto' | 'x' | 'y' | 'z';
export interface ExplodeState { spread: number; dir: ExplodeDir; /** extra offset of a component dragged along an axis, mm */ manual: Record<string, V3> }
export const NO_EXPLODE: ExplodeState = { spread: 0, dir: 'auto', manual: {} };

/** Sanitise a value read from a file. */
export function readExplode(raw: unknown): ExplodeState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const manual: Record<string, V3> = {};
  if (r.manual && typeof r.manual === 'object') for (const [k, v] of Object.entries(r.manual as Record<string, unknown>)) if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x))) manual[k] = [v[0], v[1], v[2]];
  const spread = typeof r.spread === 'number' && Number.isFinite(r.spread) ? Math.max(0, Math.min(5, r.spread)) : 0;
  return { spread, dir: r.dir === 'x' || r.dir === 'y' || r.dir === 'z' ? r.dir : 'auto', manual };
}
export const isExploded = (e: ExplodeState): boolean => e.spread > 0 || Object.values(e.manual).some((v) => v.some((x) => x !== 0));

/** Where each component moves: away from the middle of all of them, `spread` times its distance from it (along the chosen axis only when
 *  the direction is x, y or z), plus the component's own drag. `centres` are component centres; `middle` the centre of them all. */
export function explodeOffsets(centres: ReadonlyMap<string, V3>, middle: V3, e: ExplodeState, turn?: (key: string, v: V3) => V3): Map<string, V3> {
  const out = new Map<string, V3>();
  for (const [id, c] of centres) {
    const d: V3 = [c[0] - middle[0], c[1] - middle[1], c[2] - middle[2]];
    const keep: V3 = e.dir === 'auto' ? [1, 1, 1] : [e.dir === 'x' ? 1 : 0, e.dir === 'y' ? 1 : 0, e.dir === 'z' ? 1 : 0];
    const m0 = e.manual[id.split('@')[0]] ?? [0, 0, 0];
    const m = turn ? turn(id, m0) : m0;
    out.set(id, [d[0] * keep[0] * e.spread + m[0], d[1] * keep[1] * e.spread + m[1], d[2] * keep[2] * e.spread + m[2]]);
  }
  return out;
}

/** A drag offset is set on the component itself; a copy a circular component pattern makes carries it turned with the copy (a coil pulled
 *  outwards stays pulled outwards in every copy). `key` is an instance key (`F30@F34.2`): the offset is turned about the pattern's axis by that
 *  copy's angle (equal spacing: angle / count per copy, otherwise angle / (count - 1); `reverse` turns the other way). Linear copies and
 *  keys without a pattern keep the offset as it is. */
export function copyTurner(features: readonly Feat[]): (key: string, v: V3) => V3 {
  const pats = new Map(features.filter((f) => f.type === 'cpattern' && f.suppressed !== true).map((f) => [f.id, f]));
  return (key, v) => {
    let out = v;
    for (const m of key.matchAll(/@(F\d+)\.(\d+)/g)) {
      const f = pats.get(m[1]);
      const ax = (f?.axis as { axis?: string } | undefined)?.axis;
      if (!f || (ax !== 'x' && ax !== 'y' && ax !== 'z')) continue;
      const count = Math.max(1, Math.round(num(f.count, 1))), angle = num(f.angle, 360);
      const step = f.equal === true ? angle / count : count > 1 ? angle / (count - 1) : 0;
      const a = (+m[2] * step * (f.reverse === true ? -1 : 1)) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
      const [x, y, z] = out;
      out = ax === 'z' ? [c * x - sn * y, sn * x + c * y, z] : ax === 'x' ? [x, c * y - sn * z, sn * y + c * z] : [c * x + sn * z, y, -sn * x + c * z];
    }
    return out;
  };
}
