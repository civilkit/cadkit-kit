// A made-up cabinet for the hinge clip: a U-shaped carcass and two doors, each held by two hinges. The left door's hinges are
// picked door first, the right door's carcass first.

const box = (i, poly, height) => {
  const id = (k) => `F${i}p${k}`;
  return [
    { type: 'sketch', id: `F${i}`, plane: { kind: 'std', id: 'front' }, points: poly.map(([x, y], k) => ({ id: id(k), x, y })),
      entities: poly.map((_, k) => ({ type: 'line', id: `F${i}e${k}`, p1: id(k), p2: id((k + 1) % poly.length) })), constraints: [] },
    { type: 'extrude', id: `F${i + 1}`, op: 'add', sketch: `F${i}`, end: 'blind', depth: height },
  ];
};
const connector = (id, x, y, z) => ({ type: 'connector', id, name: id, anchor: { kind: 'frame', origin: [x, y, z], zDir: [0, 0, 1], xDir: [1, 0, 0] } });
const part = (features) => ({ format: 'ck-part', version: 1, features });
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const carcass = part([...box(1, [[0, 0], [8, 0], [8, -82], [292, -82], [292, 0], [300, 0], [300, -90], [0, -90]], 200),
  connector('L1', 0, 0, 30), connector('L2', 0, 0, 170), connector('R1', 300, 0, 30), connector('R2', 300, 0, 170)]);
const left = part([...box(1, rect(0, 0, 149, 8), 200), ...box(3, rect(128, 8, 138, 20), 110), connector('L1', 0, 0, 30), connector('L2', 0, 0, 170)]);
const right = part([...box(1, rect(151, 0, 300, 8), 200), ...box(3, rect(162, 8, 172, 20), 110), connector('R1', 300, 0, 30), connector('R2', 300, 0, 170)]);

const insert = (id, name, p, extra = {}) => ({ type: 'insertPart', id, name, part: p, ...extra });
const end = (component, id) => ({ kind: 'connector', id, component });
const hinge = (id, a, b) => ({ type: 'mate', id, kind: 'revolute', a, b });

export const cabinet = () => ({ ...part([
  insert('F1', 'Carcass', carcass, { fixed: true }), insert('F2', 'Left door', left), insert('F3', 'Right door', right),
  hinge('F4', end('F2', 'L1'), end('F1', 'L1')), hinge('F5', end('F2', 'L2'), end('F1', 'L2')),
  hinge('F6', end('F1', 'R1'), end('F3', 'R1')), hinge('F7', end('F1', 'R2'), end('F3', 'R2')),
]), name: 'Cabinet', upAxis: 'z' });
