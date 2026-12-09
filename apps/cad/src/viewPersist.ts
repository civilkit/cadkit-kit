// The current (unnamed) view of a part, kept in this browser between sessions: camera, display style, scene, shader, sky, hidden bodies. Not written into the
// document (an orbit would mark it modified); keyed by the part's name. Pure parts here, the timing is in main.tsx.
import { safeStorage } from '@kit/platform';
import { sanitizeSnapshot, type ViewSnapshot } from './savedViews';

export const VIEW_STATE_PREFIX = 'cad.viewstate.';
export const viewStateKey = (partName: string | null | undefined): string => VIEW_STATE_PREFIX + (partName && partName.trim() ? partName.trim() : '(untitled)');

export function serializeViewState(s: ViewSnapshot): string { return JSON.stringify({ v: 1, view: s }); }
export function parseViewState(text: string | null): ViewSnapshot | null {
  if (!text) return null;
  try { const o = JSON.parse(text) as { v?: number; view?: unknown }; return o && o.v === 1 ? sanitizeSnapshot(o.view) : null; } catch { return null; }
}
export const loadViewState = (partName: string | null | undefined): ViewSnapshot | null => parseViewState(safeStorage.get(viewStateKey(partName)));
export const saveViewState = (partName: string | null | undefined, s: ViewSnapshot): void => { safeStorage.set(viewStateKey(partName), serializeViewState(s)); };
