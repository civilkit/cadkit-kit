// How far a printed-hinge plate is folded in the editor's preview: 0 is the flat plate as printed, 1 every hinge at its angle. A view setting, not part of the
// document (the kernel takes it as the regen option `foldFraction`, and the part itself always stays at 1). The hinge editors draw the slider; the
// controller passes the value with every preview and re-previews when it changes.
import { useEffect, useState } from 'preact/hooks';

let fraction = 1;
const subs = new Set<(f: number) => void>();

/** The fraction the preview is built at (1 = folded). */
export const getFoldFraction = (): number => fraction;
/** Set the fraction (clamped to 0..1; the kernel refuses values above 0 and below 0.001, so those become 0). Returns whether it changed. */
export function setFoldFraction(f: number): boolean {
  const v = !Number.isFinite(f) ? 1 : f < 0.001 ? 0 : f > 1 ? 1 : +f.toFixed(4);
  if (v === fraction) return false;
  fraction = v;
  for (const s of subs) s(v);
  return true;
}
/** Listen for changes (the controller); returns the unsubscribe. */
export function onFoldFraction(fn: (f: number) => void): () => void { subs.add(fn); return () => { subs.delete(fn); }; }
/** The fraction, redrawing when it changes (the sliders). */
export function useFoldFraction(): number {
  const [f, set] = useState(fraction);
  useEffect(() => { subs.add(set); set(fraction); return () => { subs.delete(set); }; }, []);
  return f;
}
