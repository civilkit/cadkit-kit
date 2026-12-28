// The shapes of the 0.8.69 clips, made up in code.
const part = (name, features) => ({ format: 'ck-part', version: 1, name, seq: features.length + 1, rollback: null, counters: {}, features });
const loop = (n) => Array.from({ length: n }, (_, i) => ({ type: 'line', id: 'e' + (i + 1), p1: 'p' + i, p2: 'p' + ((i + 1) % n) }));

/** A block of half side `h` met with a ball of radius `r`: the ball's face has a round hole at every side. */
export const die = (r, plane = 'top', h = 10, hy = h, hz = h) => part('Die', [
  { type: 'sketch', id: 'F1', plane: { kind: 'std', id: plane }, points: [[-h, -hy], [h, -hy], [h, hy], [-h, hy]].map(([x, y], i) => ({ id: 'p' + i, x, y })), entities: loop(4), constraints: [] },
  { type: 'extrude', id: 'F2', name: 'Block', op: 'add', sketch: 'F1', end: 'mid', depth: 2 * hz },
  { type: 'sphere', id: 'F3', name: 'Ball', op: 'intersect', center: [0, 0, 0], radius: r },
]);

/** An arc about a point left of the axis (c < 0), turned about it. */
export const rim = (c, r, h, angle = 360) => {
  const x = c + Math.sqrt(r * r - h * h);
  return part('Rim', [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'top' }, points: [{ id: 'c', x: c, y: 0 }, { id: 'a', x, y: -h }, { id: 'b', x, y: h }, { id: 'p', x: 0, y: -h }, { id: 'q', x: 0, y: h }],
      entities: [{ type: 'arc', id: 'e1', c: 'c', p1: 'a', p2: 'b' }, { type: 'line', id: 'e2', p1: 'b', p2: 'q' }, { type: 'line', id: 'e3', p1: 'q', p2: 'p' }, { type: 'line', id: 'e4', p1: 'p', p2: 'a' }], constraints: [] },
    { type: 'revolve', id: 'F2', name: 'Turn', op: 'add', sketch: 'F1', axis: 'e3', angle },
  ]);
};

/** A plate with one rounded corner whose arc meets the top line `k` radians off tangent; `blend` on the given sides of its rim. */
export const plate = (k, blend = null, sides = [0, 1, 2, 3, 4]) => {
  const R = 15, a = [60, 25], b = [45 - k * R, 40];
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), h = Math.sqrt(R * R - d * d / 4);
  const c = [(a[0] + b[0]) / 2 - (dy / d) * h, (a[1] + b[1]) / 2 + (dx / d) * h];
  const out = [((a[0] + b[0]) / 2 - c[0]) / h, ((a[1] + b[1]) / 2 - c[1]) / h];
  const at = [[30, 0], [60, 12.5], [c[0] + R * out[0], c[1] + R * out[1]], [22.5 - 7.5 * k, 40], [0, 20]];
  const pts = [[0, 0], [60, 0], a, b, [0, 40]].map(([x, y], i) => ({ id: 'p' + i, x, y }));
  const ents = [['line', 0, 1], ['line', 1, 2], ['arc', 2, 3], ['line', 3, 4], ['line', 4, 0]].map(([type, i, j], n) => ({ type, id: 'e' + n, p1: 'p' + i, p2: 'p' + j, ...(type === 'arc' ? { c: 'c' } : {}) }));
  return part('Plate', [
    { type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' }, points: [...pts, { id: 'c', x: c[0], y: c[1] }], entities: ents, constraints: [] },
    { type: 'extrude', id: 'F2', name: 'Plate', op: 'add', sketch: 'F1', end: 'blind', depth: 10 },
    ...(blend ? [{ type: blend, id: 'F3', name: blend === 'fillet' ? 'Round' : 'Chamfer', ...(blend === 'fillet' ? { radius: 2 } : { chamferType: 'equal', distance: 2 }), edges: sides.map((i) => ({ faces: ['F2.C1', 'F2.S.e' + i], at: [...at[i], 10] })) }] : []),
  ]);
};
