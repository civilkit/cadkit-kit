// Shapes shared by the pull solver (docs/live-pull.md). Plain data, no DOM.

/** One feature of a part document (the part model's Feature, read loosely: every type goes through here). */
export type Feat = { id: string; type: string; name?: string; [k: string]: any };
export type Doc = { features: Feat[]; variables?: Array<{ name: string; expr: string | number; [k: string]: any }>; [k: string]: any };
export type V3 = [number, number, number];
import type { Facts } from './facts';

export type V2 = [number, number];
export interface Frame { o: V3; x: V3; y: V3; z: V3 }

/** A kernel request: the protocol message in, the envelope out. */
export type Request = (msg: Record<string, unknown>) => Promise<KernelAnswer> | KernelAnswer;
export interface KernelAnswer { ok: boolean; result?: any; error?: string; /** What `factsOf` says about a regen reply, when the worker worked it out. */ facts?: Facts }

/** The edit operations a plan answers with: the session's own, plus `variables` (the document's variable list, which the session has no op for). */
export type PullOp =
  | { op: 'set'; id: string; path: string; value: unknown }
  | { op: 'replace'; id: string; feature: Record<string, unknown> }
  | { op: 'variables'; variables: NonNullable<Doc['variables']> };

/** One number of the history that a plan changes. */
export interface NumberRef { feature: string; path: string; name: string; from: number }

/** What a plan does to the history: used to rank and to word the label. */
export type DriveKind =
  | 'size'       // the feature's own number: depth, distance, thickness
  | 'dimension'  // a driving dimension of a sketch
  | 'side'       // one free side of a sketch
  | 'start'      // where a feature starts, its far end staying put
  | 'spacing'    // the spacing of a pattern
  | 'thickness'  // a wall thickness
  | 'variable'   // a named variable
  | 'move'       // the whole feature moves
  | 'base'       // the thing this feature stands on
  | 'place'      // a placed part or body moves
  | 'other';     // some other number, found by trying

/** A way to move the face: `apply(doc, a)` is the document with the face moved by about `a` mm (calibrated by trial builds). */
export interface Drive {
  key: string;
  kind: DriveKind;
  label: string;
  numbers: NumberRef[];
  /** 0 for the feature that made the face, 1 for the one it stands on, and so on. */
  far: number;
  /** Other faces known beforehand to move with it (the faces of the same chamfer). */
  touches?: number;
  /** It changes several shapes alike: how many, and what to call them. `even`: they stand in a row, a grid or a ring. */
  all?: { count: number; what: string; even: boolean; /** Names of the matching faces, without piece numbers. */ faces?: string[] };
  /** The values of a symmetric pair move together on purpose. */
  symmetric?: boolean;
  apply(doc: Doc, a: number): Doc | null;
  /** The number the label shows, read from a document. */
  read?(doc: Doc): number | null;
}

export interface Plan {
  id: string;
  kind: DriveKind;
  /** Plain words with the number as it is now: "Width 100 mm". */
  label: string;
  /** The label with the new value: "Width 102 mm". */
  labelAt(d: number): string;
  numbers: NumberRef[];
  /** The part with the face moved `d` mm along its outward normal. `docAt(0)` is the part itself; past the range, the last place allowed. */
  docAt(d: number): Doc;
  /** The same as one undo step. */
  opsAt(d: number): PullOp[];
  /** The travel allowed, in mm (worked out when first asked for). Tightened by `measureRange`. */
  range: [number, number];
  /** Do the numbers allow a travel of `d`? */
  can(d: number): boolean;
  /** Is there a part for just this place? `can` asks how far it goes, once that is known; a gap on the way only shows here. */
  fits?(d: number): boolean;
  /** Finds `range` a few ms at a time, so that nobody has to wait for it later. */
  measure?(): Promise<void>;
  /** False while `range` is not found yet and finding it would take a while. */
  readonly known?: boolean;
  /** When the part has several shapes like this one: does the plan change all of them, or this one? Undefined on every other plan. */
  scope?: 'matching' | 'one';
  /** The id of the plan for the other choice, and the plan itself once it is confirmed. */
  pair?: string;
  partner?: Plan;
  /** On a `matching` plan: how many shapes, and a plain word for them ("fins"). */
  count?: number;
  what?: string;
  /** What else moves, in plain words. */
  sideEffects: string[];
  /** Faces that move besides the pulled one. */
  others: string[];
  /** The face it moves (its name can gain or lose a piece number). */
  face: string;
  /** The amount asked of the numbers for a travel of `d` (1:1 unless calibrated). */
  amount(d: number): number;
  /** Travels whose documents were built and checked already. */
  seeds: Array<{ d: number; part: Doc }>;
  /** Builds the part at `d` and corrects the amount when the travel is not proportional. */
  refine?(d: number): Promise<boolean>;
}

export interface PullCtx {
  request: Request;
  /** The regen reply for the part as it is now (its `result`); built when missing. */
  reply?: any;
  /** What was read from that reply already; then `reply` is not needed. */
  facts?: Facts;
  /** The numbers to try, in their order, when they were worked out before (`listFor`). */
  list?: Drive[];
  /** Time for trial builds, ms (default 2500). The first plan is always confirmed. */
  budgetMs?: number;
  /** The travel wanted, mm, when it is known (a typed value): plans that get there come first. */
  travel?: number;
  /** Confirm at this travel instead of a small default step. */
  probe?: number;
  /** Stop as soon as the first plan is certain; `more()` of the answer finds the others (for a drag that starts now). */
  quick?: boolean;
  /** Called before the first guess is built: the plan as it will be if the face goes as far as asked, and the travel of its trial. */
  onGuess?(plan: Plan, at: number): void;
  /** Called with the first guess that moves the face, before the others are compared: something to show at once. */
  onFirst?(plan: Plan): void;
  /** Each time one more plan is found: all so far, in their order. */
  onPlan?(plans: Plan[]): void;
  /** Called when `partner` of the first plan is known (`Plan.scope`). */
  onPair?(plan: Plan, partner: Plan): void;
  /** Awaited after `onFirst`: planning ahead stops here until the face is really wanted. `more(d)` builds the plan at `d` as one more sample. */
  hold?(plan: Plan, more: (d: number) => Promise<boolean>): Promise<void>;
  /** The first guess is also built at these travels, together with its trial: its first samples, should it hold. */
  eager?: number[];
  /** Trials at the same time, when `request` reaches several kernels (default 1). */
  width?: number;
  /** At most this many plans (default 6). */
  max?: number;
  now?(): number;
}

export interface PullAnswer { plans: Plan[]; /** Why nothing can move it, when `plans` is empty. */ reason?: string; trials: number; /** The other plans, when `quick` left some untried. The first stays first. */ more?(): Promise<Plan[]> }
