import { describe, it, expect } from 'vitest';
import { faceAnchors, faceTitles, marks, arrowOnScreen, deformScale, featureTitle, visibleFrom } from './feaMarks';
import { resultMesh } from './feaModel';
import { boxSurface, fakeResult } from './fakeFea';
import type { FeaSurface } from './types';

/** The box with its faces owned by feature F1, as the kernel names them. */
const owned = (): FeaSurface => { const s = boxSurface(); return { ...s, faces: s.faces.map((f) => 'F1.' + f) }; };
const names = (face: string) => (face.startsWith('F1.') ? 'Extrude 1' : undefined);
const titles = (s: FeaSurface, n: (f: string) => string | undefined, up: 'y' | 'z') => faceTitles(faceAnchors(s), n, up);
const marked = (s: FeaSurface, ...rest: Parameters<typeof marks> extends [unknown, ...infer R] ? R : never) => marks(faceAnchors(s), ...rest);

describe('where a mark sits on a face', () => {
  it('is on the face, with the outward normal', () => {
    const a = faceAnchors(owned()).get('F1.top')!;
    expect(a.at[2]).toBeCloseTo(1);
    expect(a.normal.map((v) => Math.round(v))).toEqual([0, 0, 1]);
    expect(a.flat).toBe(true);
  });
  it('a face that curves right round still gets a point on it, not on its axis', () => {
    // four walls under one face name: the mean centre is inside the box
    const s = boxSurface();
    const ring: FeaSurface = { ...s, faces: ['F2.C1'], triFace: Array.from(s.triFace).map(() => 0) };
    const a = faceAnchors(ring).get('F2.C1')!;
    expect(a.flat).toBe(false);
    const onSurface = [0, 1, 2].some((i) => Math.abs(a.at[i]!) < 1e-6 || Math.abs(a.at[i]! - [10, 10, 1][i]!) < 1e-6);
    expect(onSurface).toBe(true);
  });
});

describe('face names a person can read', () => {
  it('name the feature and the side, not the id', () => {
    const t = titles(owned(), names, 'z');
    expect(t.get('F1.top')).toBe('Extrude 1, top');
    expect(t.get('F1.front')).toBe('Extrude 1, front');
    expect(t.get('F1.left')).toBe('Extrude 1, left');
  });
  it('follow the up axis of the view', () => {
    expect(titles(owned(), names, 'y').get('F1.back')).toBe('Extrude 1, top');
  });
  it('number faces that would read the same, and say when one is curved', () => {
    const s = owned();
    const two: FeaSurface = { ...s, faces: [...s.faces, 'F1.top2'], positions: [...Array.from(s.positions), 0, 0, 2, 1, 0, 2, 0, 1, 2], triFace: [...Array.from(s.triFace), 6] };
    const t = titles(two, names, 'z');
    expect([t.get('F1.top'), t.get('F1.top2')]).toEqual(['Extrude 1, top 1', 'Extrude 1, top 2']);
    const ring: FeaSurface = { ...s, faces: ['F1.C1'], triFace: Array.from(s.triFace).map(() => 0) };
    expect(titles(ring, names, 'z').get('F1.C1')).toBe('Extrude 1, curved face');
  });
  it('falls back to "Face" for a feature with no name', () => {
    expect(titles(owned(), () => undefined, 'z').get('F1.top')).toBe('Face, top');
  });
});

describe('the marks drawn over the part', () => {
  const setup = { supports: ['F1.left'], loads: [{ id: 1, kind: 'force' as const, faces: ['F1.top'], value: 100, dir: 'into' as const }] };
  it('a support on each held face, an arrow on each loaded face with its value', () => {
    const m = marked(owned(), setup, null, 'stress');
    expect(m.map((x) => x.kind)).toEqual(['support', 'load']);
    const load = m[1] as Extract<(typeof m)[number], { kind: 'load' }>;
    expect(load.dir.map((v) => Math.round(v) + 0)).toEqual([0, 0, -1]);
    expect(load.push).toBe(true);
    expect(load.label).toBe('100 N');
  });
  it('a pull points away from the face, an axis load along its axis, a pressure into it', () => {
    const of = (dir: 'out' | '+x', kind: 'force' | 'pressure' = 'force') => marked(owned(), { supports: [], loads: [{ id: 1, kind, faces: ['F1.top'], value: 2, dir }] }, null, 'stress')[0] as Extract<ReturnType<typeof marks>[number], { kind: 'load' }>;
    expect(of('out').push).toBe(false);
    expect(of('+x').dir).toEqual([1, 0, 0]);
    expect(of('out', 'pressure').push).toBe(true);
    expect(of('out', 'pressure').label).toBe('2 MPa');
  });
  it('after a run, the peak of what is shown', () => {
    const r = fakeResult();
    expect(marked(owned(), setup, r, 'stress').find((x) => x.kind === 'peak')!.label).toBe('Max 100 MPa');
    expect(marked(owned(), setup, r, 'displacement').find((x) => x.kind === 'peak')!.label).toBe('Max 0.005 mm');
  });
  it('a face the part no longer has gets no mark', () => {
    expect(marked(owned(), { supports: ['F9.gone'], loads: [] }, null, 'stress')).toEqual([]);
  });
});

describe('an arrow on screen', () => {
  // 3 px is what this length of the direction would cover seen side on
  it('has a fixed length in pixels whatever the zoom, with its head on the face when pushing', () => {
    expect(arrowOnScreen({ x: 100, y: 100 }, { x: 100, y: 103 }, true, 3)).toEqual({ from: { x: 100, y: 52 }, to: { x: 100, y: 100 }, endOn: false });
  });
  it('starts on the face when pulling', () => {
    expect(arrowOnScreen({ x: 0, y: 0 }, { x: 10, y: 0 }, false, 10)).toEqual({ from: { x: 0, y: 0 }, to: { x: 48, y: 0 }, endOn: false });
  });
  it('is shorter the more it points towards or away from the viewer', () => {
    const a = arrowOnScreen({ x: 0, y: 0 }, { x: 5, y: 0 }, false, 10);
    expect(a.to.x).toBeCloseTo(24);
  });
  it('is a point-on symbol within about 30 degrees of the line of sight, as a head-on push seen off centre is', () => {
    expect(arrowOnScreen({ x: 0, y: 0 }, { x: 4.5, y: 0 }, true, 10).endOn).toBe(true);
  });
  it('is drawn as a point-on symbol when it points nearly straight at the viewer', () => {
    expect(arrowOnScreen({ x: 5, y: 5 }, { x: 5.5, y: 5 }, true, 10).endOn).toBe(true);
    expect(arrowOnScreen({ x: 5, y: 5 }, { x: 5, y: 5 }, true, 10).endOn).toBe(true);
  });
});

describe('the deformed shape', () => {
  it('is exaggerated so the largest movement reads as a twentieth of the part', () => {
    expect(deformScale(fakeResult(), 100)).toBeCloseTo(1000);
    expect(deformScale(fakeResult({ maxDisplacement: { value: 0, node: 0, position: [0, 0, 0], faces: [] } }), 100)).toBe(0);
    expect(deformScale(fakeResult({ maxDisplacement: { value: 50, node: 0, position: [0, 0, 0], faces: [] } }), 100)).toBe(1);
  });
  it('moves each node of the drawn result by its displacement', () => {
    const r = fakeResult();
    const flat = resultMesh(r, 'stress'), bent = resultMesh(r, 'stress', 1000);
    expect(Math.max(...bent.positions.filter((_, i) => i % 3 === 2))).toBeCloseTo(5);
    expect(Math.max(...flat.positions.filter((_, i) => i % 3 === 2))).toBe(0);
  });
});

describe('what a feature is called in a face name', () => {
  const doc = { features: [{ id: 'F2', type: 'extrude' }, { id: 'F3', type: 'hole', name: 'Bolt hole' }] };
  it('is the owner of the face: its own name, else what the tree calls its type, never the id', () => {
    expect(featureTitle(doc, 'F3.C1')).toBe('Bolt hole');
    expect(featureTitle(doc, 'F2.S.e1')).toBe('Extrude');
    expect(featureTitle(doc, 'F9.C0')).toBeUndefined();
  });
});

describe('faces that are not a plain feature of this part', () => {
  it('a face of an inserted part is named for that component, not the feature of the same id here', () => {
    const doc = { features: [{ id: 'F1', type: 'insertPart', name: 'Frame' }, { id: 'F2', type: 'insertPart', name: 'Door' }] };
    expect(featureTitle(doc, 'F2.C0@F1.1')).toBe('Frame');
  });
  it('a face of imported geometry is named for the import that made it', () => {
    expect(featureTitle({ features: [{ id: 'F1', type: 'importStep', name: 'Motor.step' }] }, 'F1.I1F7')).toBe('Motor.step');
  });
});

/** A quarter of a round of radius 10 about the y axis, as 8 flat strips. */
function quarterRound(): FeaSurface {
  const positions: number[] = [], triFace: number[] = [];
  const at = (i: number, y: number) => { const a = (i * Math.PI) / 16; return [10 * Math.sin(a), y, 10 * Math.cos(a)]; };
  for (let i = 0; i < 8; i++) { positions.push(...at(i, 0), ...at(i + 1, 0), ...at(i + 1, 5), ...at(i, 0), ...at(i + 1, 5), ...at(i, 5)); triFace.push(0, 0); }
  return { faces: ['F3.S.e1'], positions, triFace, failed: [], volume: 1 };
}

describe('review points', () => {
  const load = (faces: string[], id = 1, value = 500, kind: 'force' | 'pressure' = 'force') => ({ id, kind, faces, value, dir: 'into' as const });
  const loads = (m: ReturnType<typeof marks>) => m.filter((x) => x.kind === 'load') as Array<Extract<ReturnType<typeof marks>[number], { kind: 'load' }>>;
  it('one force on several faces says each face’s share of it, by area', () => {
    const m = loads(marked(owned(), { supports: [], loads: [load(['F1.top', 'F1.front'])] }, null, 'stress'));
    // top 100 mm2, front 10 mm2
    expect(m.map((x) => x.label)).toEqual(['455 N of 500 N', '45.5 N of 500 N']);
  });
  it('a pressure is the same on every face it is on', () => {
    expect(loads(marked(owned(), { supports: [], loads: [load(['F1.top', 'F1.front'], 1, 2, 'pressure')] }, null, 'stress')).map((x) => x.label)).toEqual(['2 MPa', '2 MPa']);
  });
  it('two loads on one face are numbered apart, to be drawn side by side', () => {
    const m = loads(marked(owned(), { supports: [], loads: [load(['F1.top'], 1), load(['F1.top'], 2)] }, null, 'stress'));
    expect(m.map((x) => x.nth)).toEqual([0, 1]);
  });
  it('the mark sits at the true centre of a flat face', () => {
    const at = faceAnchors(owned()).get('F1.top')!.at;
    expect([at[0], at[1]].map((v) => Math.round(v * 1000) / 1000)).toEqual([5, 5]);
  });
  it('a quarter round is curved, not sloped', () => {
    expect(titles(quarterRound(), () => 'Fillet', 'z').get('F3.S.e1')).toBe('Fillet, curved face');
  });
  it('a peak on an edge carries every direction its surface faces there', () => {
    const r = fakeResult();
    // a second boundary face through the peak node, square to the first
    const nodes = [...r.nodes, [10, 0, -10] as [number, number, number], [10, 0, -5] as [number, number, number]];
    const two = { ...r, nodes, boundaryFaces: [...r.boundaryFaces, { face: 'front', nodes: [1, 6, 0, 7, 0, 0] }] };
    const peak = marked(owned(), { supports: [], loads: [] }, two, 'stress')[0] as Extract<ReturnType<typeof marks>[number], { kind: 'peak' }>;
    expect(peak.around).toHaveLength(2);
    expect(visibleFrom(peak.around!, (n) => n[2]! > 0.5)).toBe(true);
    expect(visibleFrom(peak.around!, (n) => n[2]! < -0.5)).toBe(false);
  });
  it('a mark follows its face on the deformed shape', () => {
    const r = fakeResult();
    const m = marked(owned(), { supports: [], loads: [load(['F1.top'])] }, r, 'stress', 1000);
    expect(loads(m)[0]!.at[2]).toBeGreaterThan(faceAnchors(owned()).get('F1.top')!.at[2]);
  });
  it('the peak knows which way its surface faces, so it can be dimmed when behind', () => {
    const peak = marked(owned(), { supports: [], loads: [] }, fakeResult(), 'stress')[0] as Extract<ReturnType<typeof marks>[number], { kind: 'peak' }>;
    expect(peak.around!.map((n) => n.map((v) => Math.round(v) + 0))).toEqual([[0, 0, 1]]);
  });
});

describe('load symbols', () => {
  const loads = (values: number[]) => values.map((value, i) => ({ id: i + 1, kind: 'force' as const, faces: [i ? 'F1.left' : 'F1.top'], value, dir: 'into' as const }));
  const arrows = (m: ReturnType<typeof marks>) => m.filter((x) => x.kind === 'load') as Array<Extract<ReturnType<typeof marks>[number], { kind: 'load' }>>;
  it('are longer for a bigger load', () => {
    const got = arrows(marked(owned(), { supports: [], loads: loads([100, 400]) }, null, 'stress'));
    const of = (id: number) => got.find((a) => a.key.startsWith(`l${id}:`))!.length;
    expect(of(2)).toBe(1);
    expect(of(1)).toBeLessThan(0.8);
    expect(of(1)).toBeGreaterThan(0.3);
  });
  it('are spread over a large face, all on it', () => {
    const [a] = arrows(marked(owned(), { supports: [], loads: loads([100]) }, null, 'stress'));
    const all = [a!.at, ...a!.more!];
    expect(all.length).toBeGreaterThanOrEqual(9);
    for (const q of all) expect(q[2]).toBeCloseTo(1);
    expect(Math.max(...all.map((q) => q[0])) - Math.min(...all.map((q) => q[0]))).toBeGreaterThan(4);
  });
  it('marks the lowest stress as well as the peak', () => {
    const got = marked(owned(), { supports: [], loads: [] }, fakeResult({ vonMises: [50, 40, 3, 30, 20, 10] }), 'stress');
    expect(got.filter((m) => m.kind === 'min').map((m) => (m as { label: string }).label)).toEqual(['Min 3 MPa']);
  });
});

describe('load symbols and the lowest stress, review points', () => {
  it('a force over two faces draws each arrow by the share on that face', () => {
    const got = marked(owned(), { supports: [], loads: [{ id: 1, kind: 'force', faces: ['F1.top', 'F1.left'], value: 110, dir: 'into' }] }, null, 'stress')
      .filter((m) => m.kind === 'load') as Array<{ length?: number }>;
    expect(got[0]!.length).toBe(1);
    expect(got[1]!.length).toBeLessThan(0.7);
  });
  it('looks for the lowest stress on the surface only', () => {
    // node 6 is inside the solid: on no boundary face
    const r = fakeResult();
    const inside = { ...r, nodes: [...r.nodes, [5, 5, 0.5] as [number, number, number]], vonMises: [...r.vonMises.slice(0, 6).map(() => 7), 1], displacements: [...r.displacements, [0, 0, 0] as [number, number, number]] };
    const min = marked(owned(), { supports: [], loads: [] }, inside, 'stress').find((m) => m.kind === 'min') as { label: string };
    expect(min.label).toBe('Min 7 MPa');
  });
});

describe('the lowest stress mark', () => {
  it('knows which way its surface faces, so it can be dimmed when behind', () => {
    const min = marked(owned(), { supports: [], loads: [] }, fakeResult(), 'stress').find((m) => m.kind === 'min') as { around?: unknown[] };
    expect(min.around!.length).toBeGreaterThanOrEqual(1);
  });
});
