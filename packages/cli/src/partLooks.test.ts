import { describe, expect, it } from 'vitest';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { parseGlb } from '@kit/io';
import { DEFAULT_BODY_COLOR, finishParams } from '../../viewport/src/bodyview';
import { extractMeshBodies } from './part';
import { exportMeshFormat, type ExportSessionLike } from './exportModel';
import { listBodies, readBodyFields, splitBodies } from '../../../apps/cad/src/bodies';

// A small assembly: a root body made by F2, and the part inserted by F6 with two bodies (its features F3 and F4), plus a root body F5
// with no look. Face names as the kernel gives them: a face of an inserted part carries the insert ('F3.S.e1@F6.1'). One triangle per face,
// no shared edges, so every face is a body of its own.
const faceIds = ['F2.S1', 'F3.S.e1@F6.1', 'F4.S.e1@F6.1', 'F5.S1'];
const tri = (x: number) => [x, 0, 0, x + 1, 0, 0, x, 1, 0];
const mesh = { positions: Float32Array.from(faceIds.flatMap((_, i) => tri(i * 5))), triFace: [0, 1, 2, 3], faceIds };
const doc = (appearance: Record<string, unknown>): PartDoc => ({
  ...emptyPart('Asm'),
  features: [{ id: 'F6', type: 'insertPart', name: 'Wheel' }, { id: 'F2', type: 'extrude', name: 'Plate' }, { id: 'F5', type: 'extrude', name: 'Pin' }],
  appearance,
} as unknown as PartDoc);
// the document shape a real assembly test found: looks of the inserted part's bodies under 'feature@insert'; a root look under the plain id
const looks = {
  F2: { color: '#00ff00', finish: 'brushed' },
  'F3@F6': { color: '#ff0000', finish: 'plastic' },
  'F4@F6': { color: '#0000ff', finish: 'chrome', metallic: 0.25, roughness: 0.7 },
  F3: { color: '#999999' },   // a ROOT feature F3 (none here): must not colour the component's F3
};
const byName = (bs: ReturnType<typeof extractMeshBodies>) => new Map(bs.map((b) => [b.name, b]));

describe('extractMeshBodies: looks of bodies of inserted parts (the app rule)', () => {
  const bodies = extractMeshBodies(mesh, [], doc(looks));
  it('a body of an inserted part takes the look stored as feature@insert, not the root feature of the same number', () => {
    expect(bodies).toHaveLength(4);
    const red = bodies.find((b) => b.color === '#ff0000');
    expect(red).toBeDefined();
    expect(bodies.some((b) => b.color === '#999999')).toBe(false);
    // plastic: no metal, the finish's roughness
    expect(red).toMatchObject({ metallic: 0, roughness: finishParams('plastic').roughness });
  });
  it('a root body takes its origin feature look, and its finish becomes PBR', () => {
    const g = bodies.find((b) => b.color === '#00ff00');
    expect(g).toMatchObject({ name: 'Plate', metallic: 0.9, roughness: 0.32 });
  });
  it('explicit metallic and roughness win over the finish', () => {
    expect(bodies.find((b) => b.color === '#0000ff')).toMatchObject({ metallic: 0.25, roughness: 0.7 });
  });
  it('the bodies of a component are named after the insert, as in the Bodies panel', () => {
    expect([...byName(bodies).keys()].sort()).toEqual(['Pin', 'Plate', 'Wheel 1', 'Wheel 2']);
  });
  it('gives the same bodies, names and looks as the app export (listBodies + splitBodies)', () => {
    const rows = listBodies(faceIds.map((f) => ({ name: '@body:' + f, faces: [f], edges: [], surface: false })), readBodyFields(doc(looks)), {
      featureName: (id) => ({ F6: 'Wheel', F2: 'Plate', F5: 'Pin' } as Record<string, string>)[id] ?? null,
    });
    const app = splitBodies(mesh, rows, 'Asm', false);
    const strip = (bs: typeof app) => bs.map(({ positions: _p, normals: _n, ...rest }) => rest).sort((a, b) => a.name.localeCompare(b.name));
    expect(strip(bodies)).toEqual(strip(app));
  });
});

describe('cadkit export --format glb: looks in the file', () => {
  const session = (): ExportSessionLike => ({
    bodyForView: async () => ({ mesh: { ...mesh, positions: mesh.positions }, edges: [] }),
    exportMesh: async () => { throw new Error('not asked'); },
    massProps: async () => ({}),
  });
  const lin = (h: string) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  it('writes the nested look, and a body with no look in the viewport default (default colour, satin metal)', async () => {
    const r = await exportMeshFormat(session(), doc(looks), 'glb');
    const g = parseGlb(r.data as Uint8Array);
    const mat = new Map(g.bodies.map((b) => [b.name, b.material.pbrMetallicRoughness]));
    const close = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    expect(mat.size).toBe(4);
    const reds = [...mat.values()].filter((m) => close(m.baseColorFactor.slice(0, 3), lin('#ff0000')));
    expect(reds).toHaveLength(1);
    const pin = mat.get('Pin')!;
    const d = finishParams(undefined);
    expect(close(pin.baseColorFactor.slice(0, 3), lin(DEFAULT_BODY_COLOR))).toBe(true);
    expect(pin.metallicFactor).toBeCloseTo(d.metalness);
    expect(pin.roughnessFactor).toBeCloseTo(d.roughness);
  });
});
