// "Hide a sketch once a feature uses it" (a setting, off by default): the sketches a feature newly refers to, so the app can hide their outline in the view.
type Feature = Record<string, unknown>;

/** The sketch ids a feature builds from (extrude, cut, revolve, sweep, loft ...); a sketch itself uses none. */
export function sketchesUsedBy(f: Feature): string[] {
  if (f.type === 'sketch' || f.type === 'sketch3d') return [];
  const out: string[] = [];
  if (typeof f.sketch === 'string') out.push(f.sketch);
  for (const k of ['sketches', 'guides', 'profiles']) if (Array.isArray(f[k])) for (const s of f[k] as unknown[]) if (typeof s === 'string') out.push(s);
  for (const k of ['path', 'centreLine', 'axisSketch']) if (typeof f[k] === 'string') out.push(f[k] as string);
  return out;
}

/** The sketches to hide after the feature list changed from `prev` to `next`: only when features were ADDED to the end of what was there (a feature created),
 *  never when another document was opened or the list was reordered; only sketches the document really has. */
export function sketchesToHide(prev: Feature[] | null, next: Feature[]): string[] {
  if (!prev || next.length <= prev.length) return [];
  if (!prev.every((f) => next.some((g) => g.id === f.id))) return [];
  const had = new Set(prev.map((f) => String(f.id)));
  const sketches = new Set(next.filter((f) => f.type === 'sketch' || f.type === 'sketch3d').map((f) => String(f.id)));
  const out: string[] = [];
  for (const f of next) if (!had.has(String(f.id))) for (const s of sketchesUsedBy(f)) if (sketches.has(s) && !out.includes(s)) out.push(s);
  return out;
}

/** The features a document itself marks `visible: false` (an importer's planes and sketches): hidden in the view when the document is opened. Only the view's hidden set is filled; the user's later show and hide are not written back. */
export function hiddenByDocument(features: Feature[]): string[] {
  return features.filter((f) => f.visible === false && typeof f.id === 'string').map((f) => f.id as string);
}
