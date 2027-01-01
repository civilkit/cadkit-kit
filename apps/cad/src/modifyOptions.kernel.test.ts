// Every option the Fillet, Chamfer, Shell, Draft and Press Pull panels offer, built on the real kernel and measured against hand-worked
// volumes (a 20 mm cube, a 30 x 6 x 20 wall, a 40 x 25 x 10 box): an option that built but did nothing, or built the wrong shape, fails here.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import type { PartDoc } from '@ck/part-model';
import { chainRefs } from './roundChain';

type Wire = Record<string, unknown>;
type ViewEdge = { key?: string; faces?: string[]; mid?: number[]; pts: number[][] };
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });

const rect = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
  type: 'sketch', id, plane: { kind: 'std', id: 'top' },
  points: [{ id: 'p1', x: x0, y: y0 }, { id: 'p2', x: x1, y: y0 }, { id: 'p3', x: x1, y: y1 }, { id: 'p4', x: x0, y: y1 }],
  entities: [['e1', 'p1', 'p2'], ['e2', 'p2', 'p3'], ['e3', 'p3', 'p4'], ['e4', 'p4', 'p1']].map(([i, a, b]) => ({ id: i, type: 'line', p1: a, p2: b })), constraints: [],
});
const ext = (id: string, sketch: string, depth: number) => ({ type: 'extrude', id, op: 'add', sketch, end: 'blind', depth });
const CUBE = [rect('F1', 0, 0, 20, 20), ext('F2', 'F1', 20)];
const WALL = [rect('F1', 0, 0, 30, 6), ext('F2', 'F1', 20)];
const BOX = [rect('F1', 0, 0, 40, 25), ext('F2', 'F1', 10)];

async function open(features: unknown[]): Promise<Session> {
  const s = await Session.open({ format: 'ck-part', version: 1, name: 'm', features } as unknown as PartDoc); sessions.push(s); return s;
}
const edgesOf = async (f: unknown[]) => ((await (await open(f)).bodyForView())!.edges) as ViewEdge[];
/** The pick of the edge nearest a point given as (x, y along the sketch, z up); the kernel is Y-up, so a top-plane sketch lies at (x, h, -y). */
function pickAt(edges: ViewEdge[], z: number[]): Wire {
  const p = [z[0], z[2], -z[1]];
  let best: ViewEdge | null = null, at: number[] = [], d = Infinity;
  for (const e of edges) for (const m of [e.mid ?? [], ...e.pts]) {
    if (!e.faces || m.length !== 3) continue;
    const q = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
    if (q < d) { d = q; best = e; at = m; }
  }
  if (!best || d > 1) throw new Error('no edge near ' + z);
  return { faces: [...best.faces!], at: [...at] };
}
/** Volume change of `features` against `base` mm³, after checking it built with no error. */
async function delta(features: unknown[], base: number): Promise<number> {
  const s = await open(features);
  expect((await s.verify()).regen.errors).toEqual([]);
  return (await s.facts()).volume! - base;
}
const near = (v: number, want: number, rel = 0.002) => expect(Math.abs(v - want)).toBeLessThanOrEqual(Math.max(Math.abs(want) * rel, 0.01));
const SP = (r: number) => (1 - Math.PI / 4) * r * r;   // the section a round of radius r takes off a right-angle edge

describe('fillet: every type and profile builds the shape it names', { skip: !process.env.CK_WASM, timeout: 300_000 }, () => {
  it('constant, chordal, conic, curvature, variable (linear, smooth, a point), two distances, partial', async () => {
    const top = pickAt(await edgesOf(CUBE), [10, 0, 20]);
    const f = (x: Wire) => delta([...CUBE, { type: 'fillet', id: 'F3', edges: [top], ...x }], 8000);
    near(await f({ radius: 3 }), -SP(3) * 20);
    near(await f({ radius: 3, profile: 'chord' }), -SP(3 / Math.SQRT2) * 20);                 // a chord width of 3 is a radius of 3 / sqrt 2
    near(await f({ radius: 3, profile: 'conic', rho: 0.5 }), -(9 / 6) * 20);                  // rho 0.5 is a parabola: d^2 / 6 of section
    const rhos = [];
    for (const rho of [0.3, 0.7, 0.9]) rhos.push(await f({ radius: 3, profile: 'conic', rho }));
    expect(rhos[0]).toBeLessThan(rhos[1]); expect(rhos[1]).toBeLessThan(rhos[2]);              // a higher rho keeps more of the corner
    const g2 = [];
    for (const shape of [0.1, 0.5, 1]) g2.push(await f({ radius: 3, profile: 'curvature', shape }));
    expect(g2[0]).toBeGreaterThan(g2[1]); expect(g2[1]).toBeGreaterThan(g2[2]);                // a G2 round's springs lie further out as shape grows
    expect(g2[0]).toBeLessThan(-SP(3) * 20);                                                   // and always beyond the circular round's
    near(await f({ radius: 1, filletType: 'variable', radii: [1, 4] }), -(1 - Math.PI / 4) * 20 * (1 + 4 + 16) / 3);
    near(await f({ radius: 1, filletType: 'variable', radii: [1, 4], radiusLaw: 'smooth' }), -(1 - Math.PI / 4) * 20 * (1 + 3 + 9 * 13 / 35));
    near(await f({ radius: 1, filletType: 'variable', radii: [1, 1], points: [{ at: 0.5, radius: 3 }] }), -(1 - Math.PI / 4) * 20 * 13 / 3);
    near(await f({ radius: 2, filletType: 'distances', distance: 2, distance2: 4 }), -(1 - Math.PI / 4) * 8 * 20);   // a quarter ellipse
    near(await f({ radius: 3, startOffset: 5, endOffset: 3 }), -SP(3) * 12);
  });

  it('a cube corner: setback changes the corner patch; an adjacent conic and unequal variable radii are refused by name', async () => {
    const e = await edgesOf(CUBE);
    const three = [pickAt(e, [10, 0, 20]), pickAt(e, [0, 10, 20]), pickAt(e, [0, 0, 10])];
    const f = (x: Wire) => open([...CUBE, { type: 'fillet', id: 'F3', edges: three, ...x }]);
    const plain = await delta([...CUBE, { type: 'fillet', id: 'F3', edges: three, radius: 3 }], 8000);
    const set = await delta([...CUBE, { type: 'fillet', id: 'F3', edges: three, radius: 3, setback: 6 }], 8000);
    expect(Math.abs(set - plain)).toBeGreaterThan(1);
    const codes = async (x: Wire) => ((await (await f(x)).verify()).regen.errors as unknown as Array<[string, { code: string }]>).map((r) => r[1].code);
    expect(await codes({ radius: 3, profile: 'conic', rho: 0.5 })).toEqual(['blendUnsupported']);
    expect(await codes({ radius: 1, filletType: 'variable', radii: [1, 3] })).toEqual(['variableRadiusMismatch']);
  });

  it('full round: a ball between the two sides takes off (2r x r - pi r^2 / 2) per mm, across either pair of sides', async () => {
    const fr = (side1: string, side2: string) => delta([...WALL, { type: 'fillet', id: 'F3', edges: [], radius: 1, filletType: 'fullRound', side1, center: 'F2.C1', side2 }], 3600);
    near(await fr('F2.S.e1', 'F2.S.e3'), -(18 - (Math.PI * 9) / 2) * 30);
    near(await fr('F2.S.e2', 'F2.S.e4'), -(450 - (Math.PI * 225) / 2) * 6);
  });

  it('follow tangent edges: the chain from one top edge runs through the rounded corner, and the round builds on all of it', async () => {
    const rounded = [...CUBE, { type: 'fillet', id: 'F3', edges: [pickAt(await edgesOf(CUBE), [20, 0, 10])], radius: 3 }];
    const e = await edgesOf(rounded);
    const all = chainRefs([pickAt(e, [8.5, 0, 20])], e as never)!;   // the front top edge now runs 0..17
    expect(all.length).toBe(3);   // front top edge, the arc over the corner round, right top edge
    const one = await delta([...rounded, { type: 'fillet', id: 'F4', edges: [pickAt(e, [8.5, 0, 20])], radius: 1 }], 8000);
    const chain = await delta([...rounded, { type: 'fillet', id: 'F4', edges: all, radius: 1 }], 8000);
    expect(chain).toBeLessThan(one - 0.3);
  });
});

describe('chamfer: every type', { skip: !process.env.CK_WASM, timeout: 300_000 }, () => {
  it('equal, two distances (and Swap), distance and angle, variable, partial', async () => {
    const top = pickAt(await edgesOf(CUBE), [10, 0, 20]);
    const c = (x: Wire) => [...CUBE, { type: 'chamfer', id: 'F3', edges: [top], ...x }];
    near(await delta(c({ chamferType: 'equal', distance: 3 }), 8000), -90);
    near(await delta(c({ chamferType: 'angle', distance: 3, angle: 30, face: 'F2.C1' }), 8000), -0.5 * 9 * Math.tan(Math.PI / 6) * 20);
    near(await delta(c({ chamferType: 'variable', distance: 4, startDistance: 4, endDistance: 1 }), 8000), -70);
    near(await delta(c({ chamferType: 'equal', distance: 2, startOffset: 5, endOffset: 3 }), 8000), -24);
    // distance 1 is measured on the named face (the top); Swap puts it on the other face
    const cut = async (flip: boolean) => {
      const s = await open(c({ chamferType: 'distances', distance: 2, distance2: 5, face: 'F2.C1', ...(flip ? { flip: true } : {}) }));
      expect((await s.verify()).regen.errors).toEqual([]);
      near((await s.facts()).volume! - 8000, -100);
      return ((await s.bodyForView())!.edges as ViewEdge[]).filter((x) => x.mid && Math.abs(x.mid[0] - 10) < 0.01 && Math.abs(x.mid[2]) < 0.01 || (x.mid && Math.abs(x.mid[0] - 10) < 0.01 && Math.abs(x.mid[1] - 20) < 0.01)).map((x) => x.mid!.map((n) => Math.round(n * 100) / 100 || 0));
    };
    expect(await cut(false)).toEqual(expect.arrayContaining([[10, 20, -2], [10, 15, 0]]));
    expect(await cut(true)).toEqual(expect.arrayContaining([[10, 20, -5], [10, 18, 0]]));
  });
});

describe('shell, draft, press pull, delete face', { skip: !process.env.CK_WASM, timeout: 300_000 }, () => {
  it('shell: inward, outward, closed, an own wall, two open faces', async () => {
    const sh = (x: Wire) => delta([...BOX, { type: 'shell', id: 'F3', faces: ['F2.C1'], thickness: 2, ...x }], 10000);
    near(await sh({}), -36 * 21 * 8);
    near(await sh({ outward: true }), 44 * 29 * 12 - 20000);
    near(await sh({ faces: [] }), -36 * 21 * 6);
    near(await sh({ faceThickness: [{ face: 'F2.S.e1', thickness: 5 }] }), -36 * 18 * 8);
    near(await sh({ faces: ['F2.C1', 'F2.S.e2'] }), -38 * 21 * 8);
  });
  it('draft: 5 degrees about the bottom tilts the side by h^2 tan / 2 per mm; Flip tilts it the other way', async () => {
    const w = 0.5 * 100 * Math.tan((5 * Math.PI) / 180) * 40;
    const dr = (x: Wire) => delta([...BOX, { type: 'draft', id: 'F3', faces: ['F2.S.e1'], angle: 5, neutral: { kind: 'face', id: 'F2.C0' }, ...x }], 10000);
    near(await dr({}), -w);
    near(await dr({ flip: true }), w);
  });
  it('press pull: Offset (and Flip), Straight, a draft and a scale taper', async () => {
    const pp = (x: Wire) => delta([...BOX, { id: 'F3', faces: ['F2.C1'], ...x }], 10000);
    near(await pp({ type: 'moveFace', mode: 'offset', distance: 5 }), 5000);
    near(await pp({ type: 'moveFace', mode: 'offset', distance: 5, flip: true }), -5000);
    near(await pp({ type: 'pressPull', continue: 'straight', distance: -4 }), -4000);
    near(await pp({ type: 'pressPull', continue: 'straight', distance: 10, taper: { type: 'draft', angle: 5 } }), (10 / 6) * (1000 + 4 * (40 + 10 * Math.tan(Math.PI / 36)) * (25 + 10 * Math.tan(Math.PI / 36)) + (40 + 20 * Math.tan(Math.PI / 36)) * (25 + 20 * Math.tan(Math.PI / 36))));
    near(await pp({ type: 'pressPull', continue: 'straight', distance: 10, taper: { type: 'scale', endScale: 1.2 } }), (10 / 3) * (1000 + 1440 + Math.sqrt(1000 * 1440)));
  });
  it('delete face: Heal the gap takes a round away and the cube is whole again', async () => {
    const rounded = [...CUBE, { type: 'fillet', id: 'F3', edges: [pickAt(await edgesOf(CUBE), [10, 0, 20])], radius: 3 }];
    near(await delta([...rounded, { type: 'deleteFace', id: 'F4', faces: ['F3.B0'], mode: 'heal', edges: [] }], 8000), 0);
  });
});

describe('fillet holding the far edge, and the dome shapes the panel offers', { skip: !process.env.CK_WASM, timeout: 300_000 }, () => {
  // an L-shaped step: a floor 30 deep in front of a wall 10 high, 40 long
  const STEP = [{ type: 'sketch', id: 'F1', plane: { kind: 'std', id: 'front' },
    points: [[0, 0], [40, 0], [40, 5], [10, 5], [10, 15], [0, 15]].map(([x, y], i) => ({ id: 'p' + i, x, y })),
    entities: [0, 1, 2, 3, 4, 5].map((i) => ({ id: 'e' + i, type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % 6) })), constraints: [] }, ext('F2', 'F1', 40)];
  it('past the largest smooth radius it builds another shape than the plain round', async () => {
    const corner = { faces: ['F2.S.e2', 'F2.S.e3'], at: [10, 5, 20] };
    const vol = async (x: Wire) => {
      const s = await open([...STEP, { type: 'fillet', id: 'F3', radius: 25, edges: [corner], ...x }]);
      const errors = (await s.verify()).regen.errors;
      console.log('STEPBLOCK', JSON.stringify(x), JSON.stringify(errors), (await s.facts()).volume);
      expect(errors).toEqual([]);
      return (await s.facts()).volume!;
    };
    expect(Math.abs((await vol({ holdEdge: true })) - (await vol({})))).toBeGreaterThan(10);
  });
  it('a rectangular face takes an automatic dome, a smooth one and a reversed smooth one', async () => {
    const f = (x: Wire) => delta([...BOX, { type: 'dome', id: 'F3', face: 'F2.C1', height: 3, ...x }], 10000);
    expect(await f({})).toBeGreaterThan(0);
    expect(await f({ elliptical: false })).toBeGreaterThan(0);
    expect(await f({ elliptical: false, tangent: false, flip: true })).toBeLessThan(0);
  });
});
