// One-click fixes the feature editor offers next to a refused edit (pure; main.tsx applies them to the draft).
//   a size too large + the kernel's maxSize      ->  Use the largest size (X mm)   (any feature: shell, move face, draft, thin wall, hole, and fillet / chamfer once the kernel names one)
//   shell too thick + the kernel's maxThickness  ->  Use suggested thickness       (older kernels, no maxSize)
//   cut that misses the body                     ->  Flip direction (with the message `The cut does not touch the body in this direction. Flip?`)
import { t } from './i18n';
import { maxSizeOf, maxSizeText, type MaxSize } from './diagnosticsText';

export type EditorFix = { key: 'thickness'; label: string; path: 'thickness'; value: number } | { key: 'flip'; label: string; path: 'flip'; value: boolean } | { key: 'maxSize'; label: string; path: string; value: unknown };

/** The draft patch that puts the kernel's largest size in its field: a top-level field that holds a number (or is not set), or one level down in an object (`thin.thickness`). Null when the field holds something else (a variable fillet's radii pair) or already has that value. */
export function maxSizeFix(m: MaxSize, eff: Record<string, unknown>): Extract<EditorFix, { key: 'maxSize' }> | null {
  const label = t('diag.fix.maxSize', { size: maxSizeText(m) });
  // a row of a list: `faceThickness[1].thickness` (a shell's own wall of its second face) writes the whole list back with that one number changed
  const row = /^([A-Za-z]\w*)\[(\d+)\]\.(\w+)$/.exec(m.param);
  if (row) {
    const list = eff[row[1]];
    const i = Number(row[2]);
    const cur = Array.isArray(list) ? list[i] : null;
    if (!cur || typeof cur !== 'object' || ((cur as Record<string, unknown>)[row[3]] !== undefined && typeof (cur as Record<string, unknown>)[row[3]] !== 'number') || (cur as Record<string, unknown>)[row[3]] === m.value) return null;
    return { key: 'maxSize', label, path: row[1], value: (list as unknown[]).map((x, j) => (j === i ? { ...(x as Record<string, unknown>), [row[3]]: m.value } : x)) };
  }
  const [head, ...rest] = m.param.split('.');
  if (rest.length > 1) return null;
  if (rest.length === 1) {
    const parent = eff[head];
    if (!parent || typeof parent !== 'object' || Array.isArray(parent)) return null;
    const cur = (parent as Record<string, unknown>)[rest[0]];
    if ((cur !== undefined && typeof cur !== 'number') || cur === m.value) return null;
    return { key: 'maxSize', label, path: head, value: { ...(parent as Record<string, unknown>), [rest[0]]: m.value } };
  }
  const cur = eff[head];
  if ((cur !== undefined && typeof cur !== 'number') || cur === m.value) return null;
  return { key: 'maxSize', label, path: head, value: m.value };
}
/**
 * A NEW fillet or chamfer the user has not touched, whose starting size the kernel refused while naming the largest that builds: that fix, to
 * be taken at once. The starting size came from the last one used or from the body as a whole, not from the user, so there is nothing of
 * theirs to overwrite; an existing feature, or one the user has edited, only offers the one-click button.
 */
export function autoSizeFix(root: { id?: string; code: string; params?: Record<string, unknown> } | null | undefined, feature: Record<string, unknown> | null | undefined, draft: Record<string, unknown>, isNew: boolean): Extract<EditorFix, { key: 'maxSize' }> | null {
  if (!isNew || !root || !feature || (feature.type !== 'fillet' && feature.type !== 'chamfer') || Object.keys(draft).length) return null;
  return (editorFixes(root, feature, draft).fixes.find((f) => f.key === 'maxSize') as Extract<EditorFix, { key: 'maxSize' }> | undefined) ?? null;
}
export interface EditorFixes { /** replaces the generic advice line */ message?: string; fixes: EditorFix[] }

/** The largest wall with one decimal that stays under the kernel's maximum (0.05 steps when even 0.1 is too thick). */
export function suggestedThickness(max: unknown): number | null {
  const m = typeof max === 'number' ? max : Number(max);
  if (!Number.isFinite(m) || m <= 0) return null;
  const v = Math.floor((m - 1e-9) * 10) / 10;
  if (v >= 0.1) return Math.round(v * 10) / 10;
  const w = Math.floor((m - 1e-9) * 100) / 100;
  return w >= 0.01 ? Math.round(w * 100) / 100 : null;
}

/** The default Shell wall: 1.0 mm or 2% of the body's smallest bounding-box side, whichever is larger, rounded to 0.1. */
export function defaultShellThickness(box: { min: number[]; max: number[] } | null | undefined): number {
  if (!box) return 1;
  const sides = [0, 1, 2].map((i) => box.max[i] - box.min[i]).filter((x) => Number.isFinite(x) && x > 1e-9);
  const smallest = sides.length ? Math.min(...sides) : 0;
  return Math.round(Math.max(1, 0.02 * smallest) * 10) / 10;
}

export function editorFixes(root: { id?: string; code: string; params?: Record<string, unknown> } | null | undefined, feature: Record<string, unknown> | null | undefined, draft: Record<string, unknown> = {}): EditorFixes {
  if (!root || !feature) return { fixes: [] };
  const eff = { ...feature, ...draft };
  const rawMax = maxSizeOf(root.params);
  // the kernel names a blend's largest size `radius`; a chamfer's own field is its distance
  const max = rawMax && feature.type === 'chamfer' && rawMax.param === 'radius' ? { ...rawMax, param: 'distance' } : rawMax;
  // Press Pull Straight: the draft limit lives in taper.angle, and a taper that closes to a point names the longest run (maxHeight), which is the distance (the sign, join or cut, stays)
  if (feature.type === 'pressPull' && (root.id === undefined || feature.id === undefined || root.id === feature.id)) {
    const taper = eff.taper && typeof eff.taper === 'object' ? (eff.taper as Record<string, unknown>) : null;
    const sign = (v: unknown): number => (typeof v === 'number' && v < 0 ? -1 : 1);
    if (max && max.param === 'draft' && taper && taper.type === 'draft' && Math.abs(Number(taper.angle)) !== max.value) {
      return { fixes: [{ key: 'maxSize', label: t('diag.fix.maxSize', { size: maxSizeText(max) }), path: 'taper', value: { ...taper, angle: sign(taper.angle) * max.value } }] };
    }
    const h = root.code === 'draftTooLarge' ? root.params?.maxHeight : undefined;
    if (typeof h === 'number' && Number.isFinite(h) && h > 0 && typeof eff.distance === 'number' && Math.abs(eff.distance) !== h) {
      return { fixes: [{ key: 'maxSize', label: t('diag.fix.maxSize', { size: maxSizeText({ param: 'distance', value: h, unit: 'mm' }) }), path: 'distance', value: sign(eff.distance) * h }] };
    }
  }
  // the size is the refused feature's own field: not offered when the edit broke a later feature
  if (max && (root.id === undefined || feature.id === undefined || root.id === feature.id)) {
    const fix = maxSizeFix(max, eff);
    return { fixes: fix ? [fix] : [] };
  }
  if (feature.type === 'shell') {
    const v = suggestedThickness(root.params?.maxThickness);
    if (v !== null && v !== eff.thickness) return { fixes: [{ key: 'thickness', label: t('diag.fix.shellThickness', { value: String(v) }), path: 'thickness', value: v }] };
    return { fixes: [] };
  }
  if ((feature.type === 'extrude' || feature.type === 'revolve') && (eff.op === 'cut' || eff.op === 'intersect') && (root.code === 'cutNoEffect' || root.code === 'nothingToCut' || root.code === 'intersectNoOverlap')) {
    return { message: t(eff.op === 'intersect' ? 'diag.intersectFlip' : 'diag.cutFlip'), fixes: [{ key: 'flip', label: t('opt.flip'), path: 'flip', value: eff.flip !== true }] };
  }
  return { fixes: [] };
}

/** Which way a new cut should go: `auto` tries the side the body is on first, then the other, and keeps the one that touches the body. `probe` builds the feature with that flip and says whether it worked and the error codes. */
export async function autoCutFlip(first: boolean, probe: (flip: boolean) => Promise<{ ok: boolean; codes: string[] }>): Promise<{ flip: boolean; ok: boolean }> {
  const a = await probe(first);
  if (a.ok) return { flip: first, ok: true };
  if (!a.codes.some((c) => c === 'cutNoEffect' || c === 'nothingToCut' || c === 'intersectNoOverlap')) return { flip: first, ok: false };
  const b = await probe(!first);
  return b.ok ? { flip: !first, ok: true } : { flip: first, ok: false };
}

/** A cut that removed nothing: `nothing` when there is no body under the sketch at all, `miss` when a body exists but this cut does not reach it. */
export function cutProblem(feature: Record<string, unknown> | null | undefined, roots: Array<{ code: string }> | null | undefined): 'nothing' | 'miss' | null {
  if (!feature || (feature.type !== 'extrude' && feature.type !== 'revolve') || feature.op !== 'cut' || !roots) return null;
  if (roots.some((r) => r.code === 'nothingToCut')) return 'nothing';
  return roots.some((r) => r.code === 'cutNoEffect') ? 'miss' : null;
}
