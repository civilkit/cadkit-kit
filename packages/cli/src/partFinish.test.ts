import { describe, expect, it } from 'vitest';
import { emptyPart, type PartDoc } from '@ck/part-model';
import { extractMeshBodies } from './part';

// One triangle per face, two faces of two features: each is a body of its own.
const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0], triFace: [0, 1], faceIds: ['F1.a', 'F2.a'] };
const docWith = (appearance: Record<string, unknown>): PartDoc => ({ ...emptyPart('P'), appearance } as unknown as PartDoc);

describe('extractMeshBodies: finish to PBR (GLB export from the CLI)', () => {
  it('a finish gives the body its metallic and roughness; explicit PBR values win; no look leaves them unset', () => {
    const b = extractMeshBodies(mesh, [], docWith({ F1: { finish: 'brushed' }, F2: { finish: 'chrome', roughness: 0.2 } }));
    expect(b).toHaveLength(2);
    expect(b[0]).toMatchObject({ metallic: 0.9, roughness: 0.32 });
    expect(b[1]).toMatchObject({ metallic: 1, roughness: 0.2 });
    const plain = extractMeshBodies(mesh, [], docWith({}));
    expect(plain[0].metallic).toBeUndefined();
    expect(plain[0].roughness).toBeUndefined();
  });
  it('ignores an unknown finish', () => {
    const b = extractMeshBodies(mesh, [], docWith({ F1: { finish: 'velvet' } }));
    expect(b[0].metallic).toBeUndefined();
  });
});
