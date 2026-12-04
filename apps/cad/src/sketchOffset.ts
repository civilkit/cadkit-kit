// Sketch on a face at an offset, in one step: the Plane feature the sketch is drawn on. Positive distances go away from the part (along the face's
// outward normal), negative into it. Pure; main.tsx adds the feature and starts the sketch on it.

/** The distance typed in the offset box as a number (a comma is a decimal point), or null when it is not a usable offset (not a number, or 0: that is the face itself). */
export function offsetDistance(text: string): number | null {
  const v = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(v) && v !== 0 ? v : null;
}

/** The offset plane from a face (a face name such as "F2.C1"). */
export function offsetPlaneFeature(face: string, distance: number): { type: 'plane'; mode: 'offset'; base: { kind: 'face'; id: string }; offset: number } {
  return { type: 'plane', mode: 'offset', base: { kind: 'face', id: face }, offset: distance };
}
