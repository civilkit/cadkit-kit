// The numbers of a FreeCAD document that can be changed after the import, with their names, values and units: what a person sees next to the part.
import { labelOf, parseObjects, pNum, readSketch, type Obj } from './fcdoc';
import type { FcImport, FcParam } from './import';

export interface FcSize {
  path: string;
  /** the object it belongs to, and its name in FreeCAD */
  object: string; label: string;
  /** the property or constraint in plain words */
  name: string;
  value: number;
  unit: 'mm' | '°' | '';
  /** writes a new value into an imported part */
  set(part: FcImport['part'], value: number): void;
}

const words = (s: string) => s.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const COUNT = /^(Occurrences|Count|Number|Polygon|Num[A-Z]\w*)\d*$/, ANGLE = /(Angle|Taper)/;
const KIND: Record<number, string> = { 6: 'Distance', 7: 'Width', 8: 'Height', 9: 'Angle', 11: 'Radius', 18: 'Diameter' };

/** `params` of the import with what the document says about each; one entry for each path, in the order of the document's history. */
export function sizesOf(xml: string, imp: Pick<FcImport, 'params' | 'part'>): FcSize[] {
  if (!imp.params?.length) return [];
  const objs = parseObjects(new DOMParser().parseFromString(xml, 'text/xml')), out = new Map<string, FcSize & { all: FcParam[] }>(), sketches = new Map<string, ReturnType<typeof readSketch>['cons']>();
  const vars = (imp.part.variables ?? []) as Array<{ name: string; expr: string }>;
  /** a spreadsheet cell or another variable: the one the parameter writes to */
  const variable = (p: FcParam): number => {
    const probe = { ...imp.part, features: [], variables: vars.map((v) => ({ ...v })) };
    try { p.set(probe, 987654.25); } catch { return NaN; }
    const at = probe.variables.findIndex((v, i) => v.expr !== vars[i].expr);
    return at >= 0 ? Number(vars[at].expr) : NaN;
  };
  const read = (o: Obj, prop: string, p: FcParam): Pick<FcSize, 'name' | 'value' | 'unit'> | null => {
    if (prop.startsWith('Constraints.')) {
      const key = prop.slice(12), at = /^\[(\d+)\]$/.exec(key);
      if (!sketches.has(o.name)) sketches.set(o.name, readSketch(o).cons);
      const c = at ? sketches.get(o.name)![Number(at[1])] : sketches.get(o.name)!.find((x) => x.name === key);
      if (!c) return null;
      return { name: at ? KIND[c.type] ?? 'Distance' : words(key), value: c.type === 9 ? (c.value * 180) / Math.PI : Math.abs(c.value), unit: c.type === 9 ? '°' : 'mm' };
    }
    const count = COUNT.test(prop), name = words(prop.replace(/^alias:/, '').replace(/^cell:(.*)$/, (_a, c: string) => `Cell ${c.toUpperCase()}`));
    if (o.props.get(prop)?.firstElementChild?.hasAttribute('value')) { const v = pNum(o, prop, NaN); if (Number.isFinite(v)) return { name, value: v, unit: count ? '' : ANGLE.test(prop) ? '°' : 'mm' }; }
    // a cell of a table: `=20 mm`
    const cell = prop.startsWith('alias:') || prop.startsWith('cell:') ? Array.from(o.props.get('cells')?.querySelectorAll('Cell') ?? []).find((c) => c.getAttribute(prop.startsWith('alias:') ? 'alias' : 'address')?.toLowerCase() === prop.slice(prop.indexOf(':') + 1).toLowerCase()) : undefined;
    const u = /^=?\s*[-+\d.]+\s*(mm|deg|°)$/.exec(cell?.getAttribute('content')?.trim() ?? '')?.[1];
    return { name, value: variable(p), unit: u === 'mm' ? 'mm' : u ? '°' : '' };
  };
  for (const p of imp.params) {
    const had = out.get(p.path);
    if (had) { had.all.push(p); continue; }
    const dot = p.path.indexOf('.'), o = objs.get(p.path.slice(0, dot));
    if (!o) continue;
    const r = read(o, p.path.slice(dot + 1), p), all = [p];
    if (!r || !Number.isFinite(r.value)) continue;
    out.set(p.path, { path: p.path, object: o.name, label: labelOf(o), ...r, value: Math.round(r.value * 1e9) / 1e9, all, set: (part, v) => { for (const q of all) q.set(part, v); } });
  }
  // a cell with a name is listed once, under its name (the cell comes just before it)
  const list = [...out.values()].filter((s, i, all) => !(s.path.includes('.cell:') && all[i + 1]?.path.startsWith(`${s.object}.alias:`) && all[i + 1].value === s.value));
  // one that follows another by an expression is not offered: the number it follows is, and a value written over the expression would cut the tie
  const has = new Set(list.map((s) => s.object)), byLabel = new Map([...objs.values()].map((o) => [labelOf(o), o.name]));
  const follows = (s: FcSize): boolean => {
    const key = s.path.slice(s.object.length + 1).replace(/^alias:|^cell:/, '');
    for (const e of Array.from(objs.get(s.object)!.props.get('ExpressionEngine')?.querySelectorAll('Expression') ?? [])) {
      if ((e.getAttribute('path') ?? '').replace(/^\./, '') !== key) continue;
      for (const m of (e.getAttribute('expression') ?? '').matchAll(/(?:<<([^>]+)>>|([A-Za-z_]\w*))\s*\.\s*[A-Za-z_]/g)) if (has.has(m[1] ? byLabel.get(m[1]) ?? '' : m[2])) return true;
    }
    return false;
  };
  return list.filter((s) => !follows(s)).map(({ all: _all, ...s }) => s);
}
