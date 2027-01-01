// The parts a live pull is made of. A pull is a path d -> document(d), d = millimetres along the face's normal. Somebody works out which
// numbers to change (planPull in @kit/live-pull), somebody makes the pictures along the path (a FrameSource), and PullDrag joins them to
// the pointer. Plain TypeScript, no DOM, so all of it runs in tests.
export type Vec3 = [number, number, number];

export interface KernelReply { ok: boolean; result?: unknown; error?: string; trap?: string; /** Time the kernel itself took. */ ms?: number; /** When it started, on the clock all threads share. */ at?: number }

/** A kernel: one request at a time each, answers in order. */
export interface LiveKernel { request(msg: Record<string, unknown>): Promise<KernelReply>; /** The answer at once, when the kernel is in this very thread (pageKernel.ts). */ answer?(msg: Record<string, unknown>): KernelReply; /** Requests waiting or running. */ readonly load?: number }

/** A number of the history a pull changes, as shown to people. */
export interface PullNumber {
  /** The feature that owns it (the row that lights up in the history). */
  feature: string;
  /** The field inside the feature (`depth`, a sketch constraint id, a variable's name); tells two numbers of one feature apart. */
  field: string;
  /** What to call it: "Width", "Depth of Plate". */
  name: string;
  from: number;
  unit: 'mm' | 'deg' | '';
  at(d: number): number;
  /** It lights up its row in the history, and is not spelled out beside the pointer. */
  quiet?: boolean;
  /** The history has no number for this: it is the way the face went. */
  travel?: boolean;
}

/** One meaning of a pull. */
export interface PullPlan {
  id: string;
  label: string;
  numbers: PullNumber[];
  /** How far the face may go, in mm along its normal. */
  range: [number, number];
  docAt(d: number): PartJson;
  /** The same as edit operations: one undo step. */
  opsAt?(d: number): unknown[];
  /** Corrects the numbers for a travel that is not proportional to them (one or two builds). */
  refine?(d: number): Promise<boolean>;
  /** What else moves, in plain words. */
  sideEffects: string[];
  /** The other faces that move, by name: lit softly while the pull is only offered. */
  moves?: string[];
  /** Equal shapes: this plan changes all of them (`matching`, `count` of them), or only the one under the hand (`one`). `pair` is the id of the other plan. */
  scope?: 'matching' | 'one';
  pair?: string;
  count?: number;
  /** What to call them, when the solver has a word: "fins". */
  what?: string;
  /** The solver's own plan, for whoever makes the pictures. */
  solver?: unknown;
}
export interface PartJson { features: Array<Record<string, unknown> & { id: string; type: string; name?: string }>; variables?: Array<{ name: string; expr: string }>; [k: string]: unknown }

export type PlanResult = { movable: true; plans: PullPlan[]; /** The other choice of the first one (`scope`), as soon as it is known; null when there is none. */ pair?(): Promise<PullPlan | null>; /** The full list once the others are tried too (the first stays first). */ more?(): Promise<PullPlan[]> } | { movable: false; reason: string };

/** The faces and edges that changed since the frame before (see LiveChange in @kit/viewport). */
export interface FrameChange {
  faces: Array<{ name: string; positions: Float32Array; normals: Float32Array }>;
  edges: Array<{ name: string; segments: Float32Array }>;
  gone?: { faces?: string[]; edges?: string[] };
  /** Everything is listed: whatever is not, no longer exists. */
  full?: boolean;
}

export interface LiveFrame {
  /** The d this picture belongs to (it can lag behind the pointer while a build is running). */
  d: number;
  /** `built`: a real build at d. `between`: worked out between real builds and checked against a third. `near`: a real build a little way from where the hand is, shown until
   *  there is one for the hand's own place (`d` says where it belongs). `guess`: not checked: shown lighter. `none`: nothing to show for this d. */
  kind: 'built' | 'between' | 'near' | 'guess' | 'none';
  /** How far any point can be from a real build, in mm (a bound from the check; 0 for a real build). */
  err: number;
  change: FrameChange | null;
}

/** Makes the pictures for one path. */
export interface FrameSource {
  /** The best picture for d now. Must be quick: it is asked once per screen refresh. */
  /** `guess` false: a picture that is not proven is not made (`none` comes back), because the caller would not show it. */
  frame(d: number, guess: boolean): LiveFrame | Promise<LiveFrame>;
  /** Where the pointer is heading, so the next builds are the useful ones. */
  aim(d: number): void;
  /** Called when a new build arrived, so a better picture may be there for the same d. */
  onBetter: (() => void) | null;
  /** How far the pull can go as far as is known: narrower than the plan's range once a build failed. */
  limits(): [number, number];
  /** Why the part cannot be built past its limit that way (1 outwards, -1 inwards), when that is known. */
  wall?(way: number): string | undefined;
  /** Whether the last place that can be built that way is known for sure; until then `limits` is where it is thought to be. */
  ended?(way: 1 | -1): boolean;
  /** The ways this pull does not go at all, once that was tried. */
  shut?(): Promise<Array<1 | -1>>;
  /** The hand took hold, or let go: while it holds, everything goes into this pull. */
  hold?(on: boolean): void;
  /** The body as it was before the pull is on screen again (Esc): what changed is counted from there. */
  rewind(): void;
  /** Builds finished and builds failed so far, for the meter. */
  readonly stats: { builds: number; failed: number; buildMs: number; /** What the kernel itself took for each frame. */ frameMs?: number[] };
  close(): void;
}
