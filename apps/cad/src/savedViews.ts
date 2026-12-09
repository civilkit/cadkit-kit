// Saved views: named looks of the viewport the user keeps for a part, and the pure rules around them (capture, tolerant reading, naming, shortcuts).
// A view holds the camera, the up axis, the display style, the edges layer, the scene (lighting preset and strength, background), the shader and the sky,
// and which bodies are hidden. It holds NO colours, finishes or materials: those belong to the part and its bodies (docs/bodies-appearance.md).
// Kept in the document's `view.saved` (viewer state: no feature, no undo step, exports unchanged); see `mergeViewField`.
import type { DisplayStyle, LightPreset, BackgroundMode } from '@kit/viewport';
import { DISPLAY_STYLES, LIGHT_PRESETS, BACKGROUND_MODES } from '@kit/viewport';
import { BODY_SHADERS, type BodyShader } from './shaderPresets';

export type V3 = [number, number, number];
export interface ViewCamera { pos: V3; target: V3; zoom: number; ortho: boolean }
/** The layers the Display panel's Layers tab toggles (the keys of the store's display). */
export const LAYER_KEYS = ['edges', 'sketches', 'curves', 'planes', 'axes', 'grid', 'relations', 'dimensions', 'threads', 'tangent', 'issues'] as const;
export type LayerKey = (typeof LAYER_KEYS)[number];
export type ViewLayers = Partial<Record<LayerKey, boolean>>;
export interface ViewLookState { style?: DisplayStyle; light?: LightPreset; intensity?: number; background?: BackgroundMode }
/** What a view captures. Every part but the camera is optional so a view written by an older version, or by hand, still applies what it has. */
export interface ViewSnapshot {
  camera: ViewCamera;
  up?: 'y' | 'z';
  look?: ViewLookState;
  edges?: boolean;
  /** Which layers are on. Missing (a view saved before this existed) leaves the layers as they are; a key that is missing leaves that layer alone. */
  layers?: ViewLayers;
  shader?: { body: BodyShader; sky: number | null };
  hiddenBodies?: string[];
}
export interface SavedView extends ViewSnapshot { id: string; name: string }

export const MAX_VIEWS = 24;
export const MAX_NAME = 40;
/** The keys of the first nine: Alt+Shift+1..9. (Alt+1..5 are the display styles, Ctrl+1..7 the standard views, Ctrl+Alt+1..9 the tabs.) */
export const viewShortcut = (index: number): string | undefined => (index >= 0 && index < 9 ? `Alt+Shift+${index + 1}` : undefined);

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const vec = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every((x) => num(x) !== null) ? [v[0], v[1], v[2]] as V3 : null);
const oneOf = <T extends string>(v: unknown, ok: readonly T[]): T | undefined => ((ok as readonly unknown[]).includes(v) ? (v as T) : undefined);

/** Read one view's state, or null when there is no usable camera. Anything else that is missing or invalid is left out, never guessed. */
export function sanitizeSnapshot(raw: unknown): ViewSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>, c = (r.camera ?? {}) as Record<string, unknown>;
  const pos = vec(c.pos), target = vec(c.target), zoom = num(c.zoom);
  if (!pos || !target || zoom === null || zoom <= 0) return null;
  const out: ViewSnapshot = { camera: { pos, target, zoom, ortho: c.ortho === true } };
  if (r.up === 'y' || r.up === 'z') out.up = r.up;
  if (r.look && typeof r.look === 'object') {
    const l = r.look as Record<string, unknown>;
    const look: ViewLookState = {};
    const s = oneOf(l.style, DISPLAY_STYLES), li = oneOf(l.light, LIGHT_PRESETS), b = oneOf(l.background, BACKGROUND_MODES), n = num(l.intensity);
    if (s) look.style = s; if (li) look.light = li; if (b) look.background = b; if (n !== null) look.intensity = Math.min(2, Math.max(0.3, n));
    if (Object.keys(look).length) out.look = look;
  }
  if (typeof r.edges === 'boolean') out.edges = r.edges;
  if (r.layers && typeof r.layers === 'object') {
    const l = r.layers as Record<string, unknown>, layers: ViewLayers = {};
    for (const k of LAYER_KEYS) if (typeof l[k] === 'boolean') layers[k] = l[k] as boolean;   // unknown keys and non-booleans are dropped, never guessed
    if (Object.keys(layers).length) out.layers = layers;
  }
  if (r.shader && typeof r.shader === 'object') {
    const sh = r.shader as Record<string, unknown>;
    const sky = sh.sky === null ? null : num(sh.sky);
    out.shader = { body: oneOf(sh.body, BODY_SHADERS) ?? 'standard', sky: sky === null ? null : ((sky % 24) + 24) % 24 };
  }
  if (Array.isArray(r.hiddenBodies)) out.hiddenBodies = r.hiddenBodies.filter((x): x is string => typeof x === 'string');
  return out;
}

/** The saved list from the document's `view` field: a list of views, each with an id and a name, tolerant of junk and of duplicate ids. */
export function readSavedViews(viewField: unknown): SavedView[] {
  const raw = viewField && typeof viewField === 'object' ? (viewField as Record<string, unknown>).saved : null;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: SavedView[] = [];
  for (const x of raw) {
    const snap = sanitizeSnapshot(x);
    const id = x && typeof (x as { id?: unknown }).id === 'string' ? (x as { id: string }).id : null;
    if (!snap || !id || seen.has(id)) continue;
    seen.add(id);
    const name = typeof (x as { name?: unknown }).name === 'string' ? cleanName((x as { name: string }).name) : '';
    out.push({ ...snap, id, name: name || `View ${out.length + 1}` });
    if (out.length >= MAX_VIEWS) break;
  }
  return out;
}

export const cleanName = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
/** `View 1`, `View 2`, ...: the first unused. */
export function nextViewName(views: readonly SavedView[], base = 'View'): string {
  const used = new Set(views.map((v) => v.name));
  for (let i = 1; ; i++) if (!used.has(`${base} ${i}`)) return `${base} ${i}`;
}
export function nextViewId(views: readonly SavedView[]): string {
  const used = new Set(views.map((v) => v.id));
  for (let i = views.length + 1; ; i++) if (!used.has('v' + i)) return 'v' + i;
}

export function addView(views: readonly SavedView[], snap: ViewSnapshot, name?: string): SavedView[] {
  if (views.length >= MAX_VIEWS) return [...views];
  return [...views, { ...structuredClone(snap), id: nextViewId(views), name: cleanName(name ?? '') || nextViewName(views) }];
}
export const renameView = (views: readonly SavedView[], id: string, name: string): SavedView[] => { const n = cleanName(name); return n ? views.map((v) => (v.id === id ? { ...v, name: n } : v)) : [...views]; };
export const updateView = (views: readonly SavedView[], id: string, snap: ViewSnapshot): SavedView[] => views.map((v) => (v.id === id ? { ...structuredClone(snap), id: v.id, name: v.name } : v));
export const removeView = (views: readonly SavedView[], id: string): SavedView[] => views.filter((v) => v.id !== id);

/** The document's `view` field with the saved list replaced; hiddenBodies and anything else already there is kept. null when nothing is left (the field is dropped). */
export function mergeViewField(prev: unknown, patch: { saved?: SavedView[] | null; hiddenBodies?: string[] | null }): Record<string, unknown> | null {
  const out: Record<string, unknown> = prev && typeof prev === 'object' ? { ...(prev as Record<string, unknown>) } : {};
  if ('saved' in patch) { if (patch.saved && patch.saved.length) out.saved = structuredClone(patch.saved); else delete out.saved; }
  if ('hiddenBodies' in patch) { if (patch.hiddenBodies && patch.hiddenBodies.length) out.hiddenBodies = [...patch.hiddenBodies]; else delete out.hiddenBodies; }
  return Object.keys(out).length ? out : null;
}

const near = (a: readonly number[], b: readonly number[], eps: number): boolean => a.every((x, i) => Math.abs(x - b[i]) <= eps * Math.max(1, Math.abs(b[i])));
/** Whether the camera is (still) where a view put it, within a small tolerance: the chip stays lit until the user moves. */
export const sameCamera = (a: ViewCamera, b: ViewCamera, eps = 1e-3): boolean => a.ortho === b.ortho && near(a.pos, b.pos, eps) && near(a.target, b.target, eps) && Math.abs(a.zoom - b.zoom) <= eps * Math.max(1, b.zoom);
