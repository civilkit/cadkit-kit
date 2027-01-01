// What the parts of the importer share while one document is read: the objects, the features made so far, where the object being read lies
// in the part, and how a numeric property becomes a field, a variable or an editable parameter.
import { type Obj, type Pl, type V3, IDENT, first, pNum, readSketch } from './fcdoc';
import { brepEdges } from './brep';
import { makeParams } from './fcparams';
import type { FcImport, FcParam, FaceRequest, FcWarning } from './import';

export type Feat = Record<string, unknown>;
export type Part = FcImport['part'];

export interface Ctx {
  objs: Map<string, Obj>;
  features: Feat[];
  nextId(): string;
  warnings: FcWarning[];
  warn(object: string, code: string, message: string): void;
  P: ReturnType<typeof makeParams>;
  params: FcParam[];
  /** `Object.path` of the expressions the import used or reported */
  usedExpr: Set<string>;
  finalizers: Array<() => void>;
  faceRequests: FaceRequest[];
  /** the map from the coordinates of the object being read (its container's) to the part */
  M: Pl;
  /** how far the sketch being drawn is moved off its own place (an extrusion that begins away from it, the other end of a slanted one) */
  away?: V3;
  /** the body being built (a label, see plan.ts); every id handed out belongs to it */
  B: string;
  bodyOf: Map<string, string>;
  /** label -> the bodies that belong to the same object (solids of it that only touch) */
  beside: Map<string, string[]>;
  /** other ways to write a feature (see plan.ts) */
  other: Map<string, Feat[]>;
  /** text of a stored shape, bytes of a side file */
  brp(file: string): string | undefined;
  bin(file: string): Uint8Array | undefined;
  empty(file: string): boolean;
  bind(o: Obj, prop: string, feat: Feat, key: string, set?: (f: Feat, v: number) => void, scale?: number): void;
  featOf(part: Part, id: string): Feat | undefined;
  setVar(part: Part, name: string, v: number): void;
  planarFaces(fname: string, obj: string, subs: string[]): Array<{ normal: V3; at: V3; name: string; rim: V3[] }> | null;
}

export function makeCtx(objs: Map<string, Obj>, warnings: FcWarning[], files: { brp?: (f: string) => string | undefined; bin?: (f: string) => Uint8Array | undefined; empty?: (f: string) => boolean }): Omit<Ctx, 'planarFaces'> & { seq: number } {
  const warn = (object: string, code: string, message: string) => { warnings.push({ object, code, message }); };
  const P = makeParams({ objs, warn, attr: (o, k) => first(o.props.get(k))?.getAttribute('value') ?? null, constraints: (sk) => readSketch(sk).cons.map((c) => ({ name: c.name, type: c.type, value: c.value })) });
  const featOf = (part: Part, id: string) => part.features.find((f) => f.id === id) as Feat | undefined;
  const setVar = (part: Part, vname: string, v: number) => { const x = (part.variables as Array<{ name: string; expr: string }> | undefined)?.find((q) => q.name === vname); if (x) x.expr = String(v); };
  const ctx = {
    objs, features: [] as Feat[], seq: 1, warnings, warn, P, params: [] as FcParam[], usedExpr: new Set<string>(), finalizers: [] as Array<() => void>, faceRequests: [] as FaceRequest[],
    M: IDENT, B: '', bodyOf: new Map<string, string>(), beside: new Map<string, string[]>(), other: new Map<string, Feat[]>(),
    nextId: () => { const id = `F${ctx.seq++}`; ctx.bodyOf.set(id, ctx.B); return id; },
    brp: (f: string) => files.brp?.(f), bin: (f: string) => files.bin?.(f), empty: (f: string) => !!files.empty?.(f),
    featOf, setVar,
    /**
     * Make numeric field `key` of feature `feat` follow property `prop` of FreeCAD object `o`: a bound expression becomes an expression over
     * variables; an unbound property becomes an editable parameter `Object.Prop` (and follows the variable made for it when another expression refers to it).
     */
    bind(o: Obj, prop: string, feat: Feat, key: string, set?: (f: Feat, v: number) => void) {
      const stored = Number(feat[key]);
      ctx.usedExpr.add(`${o.name}.${prop}`);
      if (Math.abs(stored - pNum(o, prop, stored)) > 1e-9 * Math.max(1, Math.abs(stored))) return; // the field is not the property itself (a sign or a sum)
      const b = P.bound(o, prop, stored);
      if (b) feat[key] = '=' + b.expr;
      const id = feat.id as string, vkey = `${o.name}.${prop}`;
      // setting a bound property replaces its expression by the number
      ctx.params.push({ path: vkey, set: (part, v) => { const vr = P.peek(vkey); if (vr) setVar(part, vr.name, v); const f = featOf(part, id); if (f && (b || !vr)) (set ?? ((ff, vv) => { ff[key] = vv; }))(f, v); } });
      if (b || P.hasExpr(o, prop)) return;
      ctx.finalizers.push(() => { const vr = P.peek(vkey); if (vr) feat[key] = '=' + vr.name; });
    },
  };
  return ctx;
}

/** The edges of a stored shape by number; none when this reader cannot follow the shape (the kernel's own reading of it, verify.ts, then has the last word). */
export function storedEdges(text: string): ReturnType<typeof brepEdges> { try { return brepEdges(text); } catch { return []; } }
