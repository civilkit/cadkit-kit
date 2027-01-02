// The Boundary surface command against the real kernel: four edges of a box top give a patch (G0), and a loop that does not close is refused with the kernel's code.
import { afterEach, describe, expect, it } from 'vitest';
import { Session } from '@ck/session';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { boundarySurfaceOps } from './featureCreators';
import { faultOf, keepTangent, toSlots } from './boundarySlots';

type Wire = Record<string, unknown>;
const front = { kind: 'std', id: 'front' };
const quad = (id: string, pts: Array<[number, number]>): Wire => ({
  type: 'sketch', id, plane: front,
  points: pts.map(([x, y], i) => ({ id: 'p' + i, x, y })),
  entities: pts.map((_, i) => ({ id: 'e' + (i + 1), type: 'line', p1: 'p' + i, p2: 'p' + ((i + 1) % pts.length) })), constraints: [],
});
const sessions: Session[] = [];
afterEach(async () => { await Promise.all(sessions.splice(0).map((s) => s.close().catch(() => {}))); });
const open = async (features: Wire[]) => { const s = await Session.open({ ...emptyPart(), features } as unknown as PartDoc); sessions.push(s); return s; };

describe('boundary surface on the real kernel', () => {
  it('the command made from a sketch of four curves builds a patch with a face', async () => {
    const doc = { features: [quad('F1', [[0, 0], [20, 0], [20, 20], [0, 20]])] };
    const ops = boundarySurfaceOps({ doc, selection: [], selectedId: 'F1', mode: 'none', edges: [], box: null } as never);
    expect(ops).not.toBeNull();
    const feature = (ops![0] as { feature: Wire }).feature;
    expect(feature.type).toBe('boundarySurface');
    expect(feature.boundaries).toHaveLength(4);
    const s = await open([...(doc.features as Wire[]), { ...feature, id: 'F2' }]);
    const r = await s.regenReport();
    expect(r.errors).toEqual([]);
  }, 120_000);
  it('with nothing picked the panel opens on a draft the session accepts, which builds nothing', async () => {
    const doc = { features: [] as Wire[] };
    const feature = (boundarySurfaceOps({ doc, selection: [], selectedId: null, mode: 'none', edges: [], box: null } as never)![0] as { feature: Wire }).feature;
    const s = await open([]);
    const r = await s.edit([{ op: 'add', feature: feature as never }]);
    expect(r.ok).toBe(true);
    expect((await s.regenReport()).errors).toEqual([]);
  }, 120_000);
  // Sheets as picked in the view: their open edges (one face each) become the sides.
  const arc = (id: string, y: number, h: number): Wire[] => [
    { type: 'plane', id: 'P' + id, mode: 'frame', origin: [0, y, 0], xDir: [y < 0 ? 1 : -1, 0, 0], yDir: [0, 0, 1] },
    { type: 'sketch', id: 'S' + id, plane: { kind: 'feature', id: 'P' + id }, constraints: [],
      points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
    { type: 'surfaceExtrude', id, sketch: 'S' + id, end: 'blind', depth: 15 },
  ];
  it('two picked sheet edges make a surface between them', async () => {
    const sheets = [...arc('W1', -20, 12), ...arc('W2', 20, 8)];
    const s0 = await open(sheets);
    const edges = ((await s0.regenReport()).surfaces as Array<[string, { edges: Array<{ key: string; faces: string[]; mid: number[]; line?: boolean }> }]>).flatMap((x) => x[1].edges);
    const near = (id: string) => edges.find((e) => e.faces[0] === id + '.S.e1' && !e.line && Math.abs(Math.abs(e.mid[1]) - 20) < 1e-6)!;
    const ops = boundarySurfaceOps({ doc: { features: sheets }, selection: [near('W1').key, near('W2').key], selectedId: null, mode: 'edge', edges, box: null } as never);
    const feature = (ops![0] as { feature: Wire }).feature;
    expect(feature.boundaries).toHaveLength(2);
    const s = await open([...sheets, { ...feature, id: 'B', continuity: ['G1', 'G1'] }]);
    expect((await s.regenReport()).errors).toEqual([]);
  }, 120_000);
  it('two neighbouring sheet edges selected make a draft that waits for the other sides, not a refused surface', async () => {
    const sheet = (n: string, origin: number[], xDir: number[], h: number): Wire[] => [
      { type: 'plane', id: 'P' + n, mode: 'frame', origin, xDir, yDir: [0, 0, 1] },
      { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [], points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
      { type: 'surfaceExtrude', id: n, sketch: 'S' + n, end: 'blind', depth: 10 },
    ];
    const s = await open([...sheet('W1', [0, -20, 0], [1, 0, 0], 12), ...sheet('W2', [20, 0, 0], [0, 1, 0], 7)]);
    const edges = ((await s.regenReport()).surfaces as Array<[string, { edges: Array<{ key: string; faces: string[]; mid: number[]; pts: number[][] }> }]>).flatMap((x) => x[1].edges);
    const top = (face: string, z: number) => edges.find((e) => e.faces.length === 1 && e.faces[0] === face && Math.abs(e.mid[2] - z) < 1e-6)!.key;
    const [made] = boundarySurfaceOps({ doc: { features: [] }, selection: [top('W1.S.e1', 12), top('W2.S.e1', 7)], selectedId: null, mode: 'edge', edges, box: null } as never)!;
    expect((made as never as { feature: Wire }).feature.draftNew).toBe(true);
  }, 120_000);
  it('two U curves that touch are refused on a side the kernel made, which the panel reads as the two touching', async () => {
    const sheet = (n: string, origin: number[], xDir: number[], h: number): Wire[] => [
      { type: 'plane', id: 'P' + n, mode: 'frame', origin, xDir, yDir: [0, 0, 1] },
      { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [], points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
      { type: 'surfaceExtrude', id: n, sketch: 'S' + n, end: 'blind', depth: 10 },
    ];
    const sheets = [...sheet('W1', [0, -20, 0], [1, 0, 0], 12), ...sheet('W2', [20, 0, 0], [0, 1, 0], 7)];
    const side = (face: string, at: number[]) => ({ kind: 'edge', faces: [face], at });
    const s = await open(sheets);
    const r = await s.preview([{ op: 'add', feature: { type: 'boundarySurface', boundaries: [side('W1.S.e1', [0, -20, 12]), side('W2.S.e1', [20, 0, 7])] } as never }]);
    expect(r.ok).toBe(false);
    const err = (r.errors as unknown as Array<[string, { code: string; params: Record<string, unknown> }]>)[0][1];
    expect(faultOf(toSlots({ boundaries: [side('W1.S.e1', []), side('W2.S.e1', [])] }), err.params)).toMatchObject({ rows: [0, 2], touch: true });
  }, 120_000);
  // A sphere: the sheets round a patch of it, and its two meridians and two parallels as the sides. Every sheet carries straight on,
  // so how many of the four can be tangent depends only on how far the patch is from the sphere: the bigger, the further.
  const ball = (half: number, lat0: number, lat1: number) => {
    const D = Math.PI / 180, R = 30, at = (lon: number, lat: number) => [R * Math.cos(lat * D) * Math.cos(lon * D), R * Math.cos(lat * D) * Math.sin(lon * D), R * Math.sin(lat * D)];
    const cap = (n: number, lon: number, a: number, b: number, angle: number): Wire[] => [
      { type: 'plane', id: 'P' + n, mode: 'frame', origin: [0, 0, 0], xDir: [Math.cos(lon * D), Math.sin(lon * D), 0], yDir: [0, 0, 1] },
      { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [],
        points: [{ id: 'c', x: 0, y: 0 }, { id: 'a', x: R * Math.cos(a * D), y: R * Math.sin(a * D) }, { id: 'b', x: R * Math.cos(b * D), y: R * Math.sin(b * D) }, { id: 't', x: 0, y: 40 }],
        entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }, { id: 'ax', type: 'line', p1: 'c', p2: 't', construction: true }] },
      { type: 'surfaceRevolve', id: 'F' + n, sketch: 'S' + n, axis: 'ax', end: 'blind', angle },
    ];
    const mid = (lat0 + lat1) / 2;
    return {
      sheets: [...cap(1, -half - 18, lat0, lat1, 18), ...cap(2, -half, lat0 - 18, lat0, 2 * half), ...cap(3, half, lat0, lat1, 18), ...cap(4, -half, lat1, lat1 + 18, 2 * half)],
      sides: [['F1', at(-half, mid)], ['F2', at(0, lat0)], ['F3', at(half, mid)], ['F4', at(0, lat1)]].map(([f, p]) => ({ kind: 'edge', faces: [f + '.S.e1'], at: p })),
    };
  };
  const tangentTrial = async (b: ReturnType<typeof ball>) => {
    const s = await open(b.sheets);
    return async (flat: number[]) => (await s.preview([{ op: 'add', feature: { type: 'boundarySurface', boundaries: b.sides, continuity: [0, 1, 2, 3].map((k) => (flat.includes(k) ? 'G0' : 'G1')) } as never }])).ok;
  };
  it('a small patch of a sphere is tangent on all four sides', async () => {
    expect(await (await tangentTrial(ball(20, -15, 15)))([])).toBe(true);
  }, 120_000);
  it('a patch too big for all four keeps U1 and U2 tangent and lets the V sides touch', async () => {
    const builds = await tangentTrial(ball(35, 25, 65));
    expect(await builds([])).toBe(false);
    expect(await keepTangent(builds, [0, 1, 2, 3])).toEqual([1, 3]);
  }, 300_000);
  it('four sheet edges picked out of order make the surface, and tangent rows are still the ones picked', async () => {
    const sheet = (n: string, origin: number[], xDir: number[], h: number): Wire[] => [
      { type: 'plane', id: 'P' + n, mode: 'frame', origin, xDir, yDir: [0, 0, 1] },
      { type: 'sketch', id: 'S' + n, plane: { kind: 'feature', id: 'P' + n }, constraints: [], points: [{ id: 'c', x: 0, y: (h * h - 400) / (2 * h) }, { id: 'a', x: 20, y: 0 }, { id: 'b', x: -20, y: 0 }], entities: [{ id: 'e1', type: 'arc', c: 'c', p1: 'a', p2: 'b' }] },
      { type: 'surfaceExtrude', id: n, sketch: 'S' + n, end: 'blind', depth: 10 },
    ];
    // round the loop they are W1, W2, W3, W4; picked here as two facing ones first
    const sheets = [...sheet('W1', [0, -20, 0], [1, 0, 0], 12), ...sheet('W2', [20, 0, 0], [0, 1, 0], 7), ...sheet('W3', [0, 20, 0], [-1, 0, 0], 8), ...sheet('W4', [-20, 0, 0], [0, -1, 0], 7)];
    const at: Record<string, number[]> = { W1: [0, -20, 12], W2: [20, 0, 7], W3: [0, 20, 8], W4: [-20, 0, 7] };
    const boundaries = ['W1', 'W3', 'W2', 'W4'].map((id) => ({ kind: 'edge', faces: [id + '.S.e1'], at: at[id] }));
    const s = await open(sheets);
    const r = await s.edit([{ op: 'add', feature: { type: 'boundarySurface', boundaries } as never }]);
    expect(r.ok).toBe(true);
    expect((await s.regenReport()).errors).toEqual([]);
    // selected in that order before the command, the form's U1 and U2 are the facing sheets
    const edges = ((await (await open(sheets)).regenReport()).surfaces as Array<[string, { edges: Array<{ key: string; faces: string[]; mid: number[]; pts: number[][] }> }]>).flatMap((x) => x[1].edges);
    const key = (id: string) => edges.find((e) => e.faces[0] === id + '.S.e1' && Math.hypot(...e.mid.map((v, i) => v - at[id][i])) < 1e-6)!.key;
    const made = (boundarySurfaceOps({ doc: { features: sheets }, selection: ['W1', 'W2', 'W3', 'W4'].map(key), selectedId: null, mode: 'edge', edges, box: null } as never)![0] as unknown as { feature: { boundaries: Array<{ faces: string[] }> } }).feature;
    expect(made.boundaries.map((b) => b.faces[0].slice(0, 2))).toEqual(['W1', 'W2', 'W3', 'W4']);
    const scrambled = (boundarySurfaceOps({ doc: { features: sheets }, selection: ['W1', 'W3', 'W2', 'W4'].map(key), selectedId: null, mode: 'edge', edges, box: null } as never)![0] as unknown as { feature: { boundaries: Array<{ faces: string[] }> } }).feature;
    expect(['W1W3', 'W3W1']).toContain(scrambled.boundaries[0].faces[0].slice(0, 2) + scrambled.boundaries[2].faces[0].slice(0, 2));
  }, 120_000);
});
