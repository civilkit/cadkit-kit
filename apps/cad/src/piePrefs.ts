/** Pie (marking) menus: on by default (a setting saved earlier is kept). When on, the pie keys (A, D, W unless rebound in the keyboard shortcuts) open a radial menu at the pointer.
 *  Remembered in the browser. */
export interface PiePrefs { enabled: boolean }
export const DEFAULT_PIE_PREFS: PiePrefs = { enabled: true };

export function sanitizePiePrefs(raw: unknown): PiePrefs {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_PIE_PREFS.enabled };
}

const KEY = 'cad.piePrefs';
export function loadPiePrefs(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): PiePrefs {
  try { return sanitizePiePrefs(JSON.parse(storage?.getItem(KEY) ?? 'null')); } catch { return DEFAULT_PIE_PREFS; }
}
export function savePiePrefs(p: PiePrefs, storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { storage?.setItem(KEY, JSON.stringify(p)); } catch { /* private window: keep the setting for this session only */ }
}
