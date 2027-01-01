// Reading and writing numbers of a part document without changing the original: plain numbers, expressions and the variables behind them.
import { evalExpr, identifiers, resolveVariables, type Scope } from '../../ui/src/expr';
import type { Doc, Drive, DriveKind, Feat, NumberRef } from './types';

export const featOf = (doc: Doc, id: string): Feat | undefined => doc.features.find((f) => f.id === id);

export function withFeat(doc: Doc, id: string, fn: (f: Feat) => Feat | null): Doc | null {
  const i = doc.features.findIndex((f) => f.id === id);
  if (i < 0) return null;
  const f = fn(doc.features[i]);
  if (!f) return null;
  const features = doc.features.slice();
  features[i] = f;
  return { ...doc, features };
}

export function getPath(o: any, path: string): any {
  for (const k of path.split('.')) o = o?.[k];
  return o;
}
export function setPath(o: any, path: string, value: unknown): any {
  const [k, ...rest] = path.split('.');
  const c: any = Array.isArray(o) ? o.slice() : { ...o };
  c[k] = rest.length ? setPath(c[k] ?? {}, rest.join('.'), value) : value;
  return c;
}

const scopes = new WeakMap<object, Scope>();
export function scopeOf(doc: Doc): Scope {
  const vars = listOf(doc);
  let s = scopes.get(vars);
  if (!s) { s = resolveVariables(vars.map((v) => ({ name: v.name, expr: String(v.expr) }))); scopes.set(vars, s); }
  return s;
}

/** Is it an expression (not a plain number, or a number written as text)? */
export const isExpr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && !Number.isFinite(Number(v));

/** The value of a field; null when it holds none. */
export function valueOf(doc: Doc, v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v);
  if (Number.isFinite(n)) return n;
  const e = evalExpr(v, scopeOf(doc).values);
  return e.ok ? e.value : null;
}

/** The list of variables; some old parts have an empty object there. */
const listOf = (doc: Doc): NonNullable<Doc['variables']> => (Array.isArray(doc.variables) ? doc.variables : []);
/** The variables with a plain value that an expression depends on, nearest first. */
export function rootVariables(doc: Doc, expr: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (src: string): void => {
    for (const id of identifiers(src)) {
      if (seen.has(id)) continue;
      const v = listOf(doc).find((x) => x.name === id);
      if (!v) continue;
      seen.add(id);
      if (identifiers(String(v.expr)).some((k) => listOf(doc).some((x) => x.name === k))) walk(String(v.expr));
      else out.push(id);
    }
  };
  walk(expr);
  return out;
}

export function withVariable(doc: Doc, name: string, value: number): Doc {
  return { ...doc, variables: listOf(doc).map((v) => (v.name === name ? { ...v, expr: tidy(value) } : v)) };
}
/** Drops the float dust of a sum (1e-10 mm). */
export const clean = (x: number): number => Math.round(x * 1e10) / 1e10 + 0;
export const tidy = (x: number): string => String(Object.is(x, -0) ? 0 : x);

/** Finds `x` near `x0` with `f(x) = want`: secant steps with a bracket kept once there is one. Null when it does not get there. */
/** `slope` (what `f` changes by per unit, when known) makes the first try the right one for a straight line, and says f(x0) = 0. `near`: as good as there. */
export function root(f: (x: number) => number | null, x0: number, want: number, slope = 0, near = 1e-11): number | null {
  const y0 = slope ? 0 : f(x0);
  if (y0 === null) return null;
  if (Math.abs(y0 - want) < 1e-12) return x0;
  let h = slope ? want / slope : Math.max(1e-3, Math.abs(x0) * 1e-3);
  let a = x0, fa = y0 - want;
  let b = x0 + h, yb = f(b);
  if (slope && yb === null) return null;                      // the place itself cannot be reached
  if (yb === null || Math.abs(yb - y0) < 1e-14) { h = -h; b = x0 + h; yb = f(b); }
  if (yb === null) return null;
  let fb = yb - want;
  for (let i = 0; i < 60; i++) {
    if (Math.abs(fb) < near) return b;
    if (fb === fa) return Math.abs(fb) < 1e-8 ? b : null;
    let c = b - (fb * (b - a)) / (fb - fa);
    if (!Number.isFinite(c)) return null;
    let yc = f(c), k = 0;
    while (yc === null && k++ < 6) { c = (b + c) / 2; yc = f(c); }
    if (yc === null) return null;
    a = b; fa = fb; b = c; fb = yc - want;
    if (Math.abs(b - a) < 1e-14 * (1 + Math.abs(b))) return Math.abs(fb) < 1e-8 ? b : null;
  }
  return Math.abs(fb) < 1e-8 ? b : null;
}

export interface FieldOpts { kind: DriveKind; name: string; far?: number; symmetric?: boolean; /** Lowest value the number may take. */ min?: number }

/** Ways to add `rate * a` to a numeric field: the number itself, or each variable behind its expression. */
export function fieldDrives(doc: Doc, id: string, path: string, rate: number, o: FieldOpts): Drive[] {
  const f = featOf(doc, id);
  if (!f || !Number.isFinite(rate) || rate === 0) return [];
  const raw = getPath(f, path);
  const v0 = raw === undefined ? null : valueOf(doc, raw);
  if (v0 === null) return [];
  const min = o.min ?? -Infinity;
  const num: NumberRef = { feature: id, path, name: o.name, from: v0 };
  if (!isExpr(raw)) {
    return [{
      key: `${id}.${path}`, kind: o.kind, label: o.name, numbers: [num], far: o.far ?? 0, symmetric: o.symmetric, read: (d) => valueOf(d, getPath(featOf(d, id), path)),
      apply(d, a) {
        const cur = valueOf(d, getPath(featOf(d, id), path));
        if (cur === null) return null;
        const v = clean(cur + rate * a);
        return v > min ? withFeat(d, id, (x) => setPath(x, path, v)) : null;
      },
    }];
  }
  return rootVariables(doc, raw).map((name): Drive => ({
    key: `var.${name}`, kind: 'variable', label: name, far: o.far ?? 0,
    numbers: [{ feature: '', path: name, name, from: scopeOf(doc).values[name] }], read: (d) => scopeOf(d).values[name] ?? null,
    apply(d, a) {
      const cur = valueOf(d, raw);
      const x0 = scopeOf(d).values[name];
      if (cur === null || x0 === undefined) return null;
      if (a === 0) return d;
      const want = cur + rate * a;
      if (!(want > min)) return null;
      const x = root((q) => valueOf(withVariable(d, name, q), raw), x0, want);
      return x === null ? null : withVariable(d, name, x);
    },
  }));
}

/** Two edits as one: both applied with the same amount. */
export function both(a: Drive, b: Drive, o: Partial<Drive>): Drive {
  return {
    ...a, ...o, key: `${a.key}+${b.key}`, numbers: [...a.numbers, ...b.numbers],
    apply(d, x) { const m = a.apply(d, x); return m && b.apply(m, x); },
  };
}
