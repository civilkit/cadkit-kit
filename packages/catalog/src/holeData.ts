// Hole data and the pure rules of the Hole editor: the ISO size table the kernel uses, the diameter a (kind, size, fit)
// gives, the defaults for a new hole, and the draft patches each control makes. No DOM here, so all of it is tested
// without a browser (holeData.test.ts; holeData.kernel.test.ts compares the table against the kernel).

export type HoleKind = 'simple' | 'cbore' | 'csink';
export type HoleFit = 'tap' | 'close' | 'normal' | 'loose';
export type HoleEnd = 'blind' | 'through' | 'upToNext' | 'upToFace' | 'offsetFromFace';
export const HOLE_KINDS: HoleKind[] = ['simple', 'cbore', 'csink'];
export const HOLE_FITS: HoleFit[] = ['tap', 'close', 'normal', 'loose'];
/**
 * "Up to next" drills to the first wall of the body (the kernel stops at the first exit of the hole's axis, hole.rs
 * `first_exit`; before that every end but `blind` drilled through the whole part). Turn it off only for a wasm older than
 * that change (holeTool.kernel.test.ts then fails the other way round). A hole that already says upToNext always shows it.
 */
export const KERNEL_HOLE_UP_TO_NEXT = true;
export const HOLE_ENDS: HoleEnd[] = KERNEL_HOLE_UP_TO_NEXT ? ['blind', 'through', 'upToNext', 'upToFace', 'offsetFromFace'] : ['blind', 'through'];
/** The value of the Size dropdown that means "no ISO size, type the diameter". */
export const CUSTOM = 'custom';
/** Included angle of the drill point (the kernel's `tip`). */
export const DRILL_TIP_ANGLE = 118;
export const CSK_ANGLE = 90;
/**
 * The kernel parses cboreDiameter / cboreDepth / cskDiameter / cskAngle, but today a counterbore is cut with the ISO
 * table values for the size and a countersink is cut as a plain hole (hole.rs, exec_hole). The editor still writes the
 * fields (so the wire is ready) and says so. holeData.kernel.test.ts fails when the kernel starts using them: then set
 * this to true.
 */
export const KERNEL_CUTS_CUSTOM_DIMS = true;

/**
 * ISO metric rows, mirrored from the `ISO` table in rebuild/crates/ck-model/src/features/hole.rs (holeData.test.ts
 * parses that file and fails when a number differs). Columns: tap drill, close, normal and loose clearance diameter,
 * counterbore diameter, counterbore depth, countersink diameter. Counterbore values are the ISO 4762 socket head
 * counterbore (ISO 4762 / DIN 974 series), countersink diameters the ISO 10642 head; plain numbers in mm.
 */
export interface IsoRow { tap: number; close: number; normal: number; loose: number; cboreD: number; cboreDepth: number; cskD: number }
const ROWS: Array<[string, number[]]> = [
  ['M2', [1.6, 2.2, 2.4, 2.6, 4.3, 2.3, 4.4]],
  ['M2.5', [2.05, 2.7, 2.9, 3.1, 5.0, 2.8, 5.5]],
  ['M3', [2.5, 3.2, 3.4, 3.6, 6.5, 3.4, 6.5]],
  ['M4', [3.3, 4.3, 4.5, 4.8, 8.0, 4.4, 8.6]],
  ['M5', [4.2, 5.3, 5.5, 5.8, 10.0, 5.4, 10.4]],
  ['M6', [5.0, 6.4, 6.6, 7.0, 11.0, 6.4, 12.4]],
  ['M8', [6.8, 8.4, 9.0, 10.0, 15.0, 8.6, 16.4]],
  ['M10', [8.5, 10.5, 11.0, 12.0, 18.0, 10.6, 20.4]],
  ['M12', [10.2, 13.0, 13.5, 14.5, 20.0, 12.6, 24.4]],
  ['M16', [14.0, 17.0, 17.5, 18.5, 26.0, 16.6, 32.4]],
  ['M20', [17.5, 21.0, 22.0, 24.0, 33.0, 20.6, 40.4]],
  ['M24', [21.0, 25.0, 26.0, 28.0, 40.0, 24.8, 48.4]],
];
export const ISO_TABLE: Record<string, IsoRow> = Object.fromEntries(ROWS.map(([n, r]) => [n, { tap: r[0], close: r[1], normal: r[2], loose: r[3], cboreD: r[4], cboreDepth: r[5], cskD: r[6] }]));
export const ISO_SIZES: string[] = ROWS.map(([n]) => n);

type Wire = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
export const kindOf = (f: Wire): HoleKind => (f.kind === 'cbore' || f.kind === 'csink' ? f.kind : 'simple');

/** The fit the kernel really uses: `tap` exists for a plain hole only, anything unknown is normal. */
export function effectiveFit(kind: HoleKind, fit: unknown): HoleFit {
  if (fit === 'close' || fit === 'loose') return fit;
  if (fit === 'tap' && kind === 'simple') return 'tap';
  return 'normal';
}

/**
 * The diameter of the hole shaft, as the kernel computes it: a plain `diameter` wins on a simple hole or when no ISO
 * `size` is set, otherwise the ISO row by fit. null when it is invalid (unknown size).
 */
export function holeDiameter(f: Wire): number | null {
  const kind = kindOf(f);
  const row = ISO_TABLE[str(f.size) ?? ''];
  if ((kind === 'simple' || !row) && f.diameter !== undefined && f.diameter !== null) return num(f.diameter);
  return row ? row[effectiveFit(kind, f.fit)] : null;
}

/** The size dropdown's current value: the ISO size, or `custom` when the hole has a plain diameter. */
export function sizeChoice(f: Wire): string {
  const kind = kindOf(f);
  const hasIso = Boolean(ISO_TABLE[str(f.size) ?? '']);
  if ((kind === 'simple' || !hasIso) && f.diameter !== undefined && f.diameter !== null) return CUSTOM;
  return str(f.size) ?? CUSTOM;
}

const round = (v: number) => Math.round(v * 100) / 100;
export function defaultDepth(d: number | null): number { return Math.max(10, round((d ?? 5) * 2)); }

/** `diameter`: the last confirmed hole was a plain (custom) diameter: the next one starts as that. */
export interface HolePrefs { kind: HoleKind; size: string; fit: HoleFit; diameter?: number }
export const DEFAULT_PREFS: HolePrefs = { kind: 'simple', size: 'M6', fit: 'normal' };
const PREFS_KEY = 'kit.hole.prefs';

export function loadHolePrefs(): HolePrefs {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) ?? 'null') as Partial<HolePrefs> | null;
    if (!raw) return DEFAULT_PREFS;
    const kind = HOLE_KINDS.includes(raw.kind as HoleKind) ? raw.kind as HoleKind : DEFAULT_PREFS.kind;
    const size = typeof raw.size === 'string' && ISO_TABLE[raw.size] ? raw.size : DEFAULT_PREFS.size;
    const fit = effectiveFit(kind, HOLE_FITS.includes(raw.fit as HoleFit) ? raw.fit : 'normal');
    const dia = num(raw.diameter);
    return { kind, size, fit, ...(kind === 'simple' && dia !== null && dia > 0 ? { diameter: dia } : {}) };
  } catch { return DEFAULT_PREFS; }
}
/**
 * Remember the type, size and fit of a confirmed hole as the next default; a simple hole of a plain diameter (a number,
 * not an expression: a variable may not exist in the next part) is remembered as that diameter.
 */
export function saveHolePrefs(f: Wire): void {
  const size = str(f.size);
  const kind = kindOf(f);
  if (kind === 'simple' && sizeChoice(f) === CUSTOM) {
    const d = num(f.diameter);
    if (d === null || d <= 0) return;
    const was = loadHolePrefs();
    try { globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({ kind: 'simple', size: was.size, fit: was.fit, diameter: d } satisfies HolePrefs)); } catch { /* storage may be blocked */ }
    return;
  }
  if (!size || !ISO_TABLE[size] || sizeChoice(f) === CUSTOM) return;
  try { globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({ kind, size, fit: effectiveFit(kind, f.fit) } satisfies HolePrefs)); } catch { /* storage may be blocked */ }
}

/** Counterbore / countersink fields for a kind and ISO size (null values mean "remove the field"). */
function dimsFor(kind: HoleKind, size: string | null): Wire {
  const row = ISO_TABLE[size ?? ''];
  const none = { cboreDiameter: null, cboreDepth: null, cskDiameter: null, cskAngle: null };
  if (!row) return none;
  if (kind === 'cbore') return { ...none, cboreDiameter: row.cboreD, cboreDepth: row.cboreDepth };
  if (kind === 'csink') return { ...none, cskDiameter: row.cskD, cskAngle: CSK_ANGLE };
  return none;
}

/** The feature a new hole starts as (Shift+H): the remembered type / size / fit (or plain diameter), a through hole. */
export function newHole(sketchId: string, flip: boolean, prefs: HolePrefs = loadHolePrefs()): Wire {
  if (prefs.kind === 'simple' && prefs.diameter !== undefined) return { type: 'hole', sketch: sketchId, kind: 'simple', diameter: prefs.diameter, end: 'through', ...(flip ? { flip: true } : {}) };
  const dims = Object.fromEntries(Object.entries(dimsFor(prefs.kind, prefs.size)).filter(([, v]) => v !== null));
  return { type: 'hole', sketch: sketchId, kind: prefs.kind, size: prefs.size, fit: effectiveFit(prefs.kind, prefs.fit), end: 'through', ...dims, ...(flip ? { flip: true } : {}) };
}

/**
 * A hole placed ON a face (a curved one: the kernel drills along the local surface normal), not on a sketch: the same remembered type / size / fit as `newHole`.
 * A cylinder takes `around` (degrees) and `alongAxis` (the kernel's middle of the face when left out); any other face takes the world point `at`, snapped to the face.
 */
export function newHoleOnFace(face: string, place: { surface?: string; at?: number[] | null }, prefs: HolePrefs = loadHolePrefs()): Wire {
  const base = newHole('', false, prefs);
  delete base.sketch;
  const where: Wire = place.at ? { at: place.at } : { around: 0 };   // where it was clicked (or the middle of the face); a cylinder without a point goes round it from the first axis
  return { ...base, face, ...where };
}

/**
 * What each control changes. A patch is `{field: value}`; `null` means the field is removed from the feature (a plain
 * `diameter` left next to a `size` would win in the kernel, so it must really go). `f` is the feature with the draft
 * applied.
 */
/** Counterbore / countersink defaults proportional to a custom shaft diameter. */
function customDimsFor(kind: HoleKind, d: number): Wire {
  const none = { cboreDiameter: null, cboreDepth: null, cskDiameter: null, cskAngle: null };
  if (kind === 'cbore') return { ...none, cboreDiameter: round(d * 1.7), cboreDepth: round(d) };
  if (kind === 'csink') return { ...none, cskDiameter: round(d * 2), cskAngle: CSK_ANGLE };
  return none;
}

export function patchKind(f: Wire, kind: HoleKind): Wire {
  if (kind === 'simple') return { kind, ...dimsFor('simple', null) };
  if (sizeChoice(f) === CUSTOM) {
    const d = holeDiameter(f) ?? 6.6;
    return { kind, size: null, fit: null, diameter: d, ...customDimsFor(kind, d) };
  }
  const size = ISO_TABLE[str(f.size) ?? ''] ? str(f.size)! : DEFAULT_PREFS.size;
  return { kind, size, diameter: null, fit: effectiveFit(kind, f.fit), ...dimsFor(kind, size) };
}
export function patchSize(f: Wire, choice: string): Wire {
  const kind = kindOf(f);
  if (choice === CUSTOM) {
    const d = holeDiameter(f) ?? 6.6;
    const keepDims = kind === 'cbore'
      ? (f.cboreDiameter != null && f.cboreDepth != null ? {} : customDimsFor(kind, d))
      : kind === 'csink'
        ? (f.cskDiameter != null ? {} : customDimsFor(kind, d))
        : {};
    return { size: null, fit: null, diameter: d, ...keepDims };
  }
  return { size: choice, diameter: null, fit: effectiveFit(kind, f.fit ?? 'normal'), ...dimsFor(kind, choice) };
}
export function patchFit(f: Wire, fit: HoleFit): Wire { return { fit: effectiveFit(kindOf(f), fit) }; }
/** An end that names the face the hole stops at (`endRef`). */
export const endsAtFace = (end: string): boolean => end === 'upToFace' || end === 'offsetFromFace';
export function patchEnd(f: Wire, end: HoleEnd): Wire {
  // the face the hole ends at and the distance from it belong to the face ends only
  const face: Wire = { ...(!endsAtFace(end) && f.endRef !== undefined ? { endRef: null } : {}), ...(end === 'offsetFromFace' ? (f.offset === undefined ? { offset: 0 } : {}) : f.offset !== undefined ? { offset: null } : {}) };
  if (end !== 'blind') return { end, ...face };
  const d = num(f.depth);
  return { end, ...face, ...(d && d > 0 ? {} : { depth: defaultDepth(holeDiameter(f)) }) };
}
