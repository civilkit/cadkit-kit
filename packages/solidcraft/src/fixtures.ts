// Small SolidCraft documents built in code for the importer's tests (shared by the tests with and without the kernel).

// A cone of surface lofted between two circles above a plate and thickened onto it (the shape of a user's file that came back with the loft
// "not imported"), and a cone of surface revolved from one line. Built here; the volumes their app gives are in import.kernel.test.ts.
export const scCircle = (id: number, name: string, z: number, r: number) => ({ id, name, type: 'sketch', suppressed: false, plane: { type: 'offset', base: { type: 'origin', name: 'XY' }, distance: String(z) }, sketch: { constraints: [], curves: [{ id: 'c1', type: 'circle', c: 0, r, construction: false }], points: [{ id: 'c', pos: [0, 0], fixed: false }] } });
export const loftWallDoc = (loft: Record<string, unknown> = {}, wall: Record<string, unknown> = {}) => ({
  format: 'solidcraft/28', units: 'mm', params: [],
  features: [
    { id: 1, name: 'Plate', type: 'box', suppressed: false, corner: [-27.5, -27.5, 0], length: '55', width: '55', height: '3', operation: 'new_body', body_names: ['Plate'] },
    scCircle(2, 'Top', 18, 15), scCircle(3, 'Bottom', 3, 25),
    { id: 4, name: 'Loft', type: 'surface_loft', suppressed: false, sections: [{ sketch: 2 }, { sketch: 3 }], body_names: ['Cone'], ...loft },
    { id: 5, name: 'Wall', type: 'thicken', suppressed: false, bodies: ['Cone'], thickness: '3', operation: 'join', targets: ['Plate'], symmetric: false, ...wall },
  ],
});
export const revolveWallDoc = (line: [number, number, number, number], rev: Record<string, unknown> = {}) => ({
  format: 'solidcraft/76', units: 'mm', params: [],
  features: [
    { id: 1, name: 'Profile', type: 'sketch', suppressed: false, plane: { type: 'origin', name: 'XZ' }, sketch: { constraints: [], curves: [{ id: 'l1', type: 'line', a: 0, b: 1, construction: false }], points: [{ id: 'p1', pos: [line[0], line[1]], fixed: false }, { id: 'p2', pos: [line[2], line[3]], fixed: false }] } },
    { id: 2, name: 'Turn', type: 'surface_revolve', suppressed: false, sketch: 1, curves: ['l1'], axis: { type: 'world', axis: 'Z' }, angle: '360 deg', body_names: ['Skin'], ...rev },
    { id: 3, name: 'Wall', type: 'thicken', suppressed: false, bodies: ['Skin'], thickness: '1', operation: 'new_body', symmetric: false },
  ],
});
