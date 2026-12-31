// Depth of field for Photo preview: where it focuses, and the lens settings the path tracer takes.
export interface Lens { blur: number; focusMm: number }
type V3 = readonly [number, number, number];

/** How far along the view the focus sits (mm): the clicked point's depth, or the view target's with nothing usable clicked. */
export function focusDepth(cam: { pos: V3; target: V3 }, point: V3 | null): number {
  const axis = [0, 1, 2].map((i) => cam.target[i]! - cam.pos[i]!), far = Math.hypot(...axis);
  if (!point || !far) return far;
  const depth = [0, 1, 2].reduce((s, i) => s + (point[i]! - cam.pos[i]!) * axis[i]!, 0) / far;
  return depth > 0 ? depth : far;
}

/** "Look" mode sets the blur as a fraction of the picture's height, so it reads the same at any model size. */
export function lensSettings(lens: Lens | undefined): Record<string, unknown> {
  return lens ? { enableDOF: true, dofMode: 'look', dofBlur: lens.blur, focusDistance: lens.focusMm / 1000 } : { enableDOF: false };
}
