import { describe, expect, it } from 'vitest';
import { importPyCadWithPreview } from '@kit/pycad';
import '../i18n';
import { registerCatalog } from '@kit/i18n';
import { filesEn } from './strings';
import { cachedChip } from './cachedChip';
import { previewViewData, wantPyPreview, PREVIEW_MIN_BODIES } from './pycadPreview';

registerCatalog('en', filesEn);

describe('Python CAD preview: the switch', () => {
  it('is on by default only above the body count', () => {
    expect(wantPyPreview(PREVIEW_MIN_BODIES, '', null)).toBe(false);
    expect(wantPyPreview(PREVIEW_MIN_BODIES + 1, '', null)).toBe(true);
  });
  it('the stored setting and the address decide otherwise, the address first', () => {
    expect(wantPyPreview(5, '', '1')).toBe(true);
    expect(wantPyPreview(5000, '', '0')).toBe(false);
    expect(wantPyPreview(5, '?pypreview=1', '0')).toBe(true);
    expect(wantPyPreview(5000, '?pypreview=0', '1')).toBe(false);
  });
});

describe('Python CAD preview: the picture as a view', () => {
  const r = importPyCadWithPreview('import sand3d as s3d\ng = s3d.at(s3d.group("leg", s3d.material(s3d.box("Leg", 10, 10, 100), "oak"), s3d.at(s3d.sphere("Knob", 12), z=100)), x=500)\ns3d.assembly("t", g)\n', 't.py');
  const v = previewViewData(r.preview);
  const body = v.body as { mesh: { positions: Float32Array; normals: Float32Array; triFace: Int32Array; faceIds: string[] }; box: { min: number[]; max: number[] } };
  it('is one mesh in the world, a face per body named after the body and its component', () => {
    expect(body.mesh.positions.length).toBe(r.preview.triangles * 9);
    expect(body.mesh.normals.length).toBe(body.mesh.positions.length);
    expect(body.mesh.triFace.length).toBe(r.preview.triangles);
    const comp = (r.part.features as Array<{ type: string; id: string }>).find((f) => f.type === 'insertPart')!.id;
    expect(body.mesh.faceIds).toEqual(r.preview.parts[0].bodies.map((b) => `${b.id}.P@${comp}.1`));
    // the colours of the import are keyed by the body's feature id: they reach the preview's faces by the same prefix
    const key = Object.keys(r.part.faceAppearance as Record<string, unknown>)[0];
    expect(body.mesh.faceIds[0].startsWith(key.slice(0, -1))).toBe(true);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < body.mesh.positions.length; i += 3) { lo = Math.min(lo, body.mesh.positions[i]); hi = Math.max(hi, body.mesh.positions[i]); }
    expect([lo, hi]).toEqual([494, 506]);
  });
  it('passes as a stored view of the part: no status for a feature the part does not have', () => {
    expect(v.status).toEqual([]);
    expect(Array.isArray((v.diag as { roots: unknown[] }).roots)).toBe(true);
    expect(v.components).toEqual([]);
  });
});

describe('Python CAD preview: the status chip', () => {
  const st = { name: 'tree.py', bodies: 2221, parts: 69, startedAt: 1000 };
  it('says preview, not cached view, with what is being built and for how long', () => {
    const chip = cachedChip(true, st, 35_000)!;
    expect(chip.label).toBe('Preview');
    expect(chip.value).toBe('exact solids building: 2221 bodies in 69 parts, 34 s');
    expect(chip.title).toMatch(/not the exact model/);
  });
  it('stays, as an error, when the exact build failed', () => {
    const chip = cachedChip(false, { ...st, failed: 'the kernel ran out of memory' })!;
    expect(chip.value).toBe('exact build failed');
    expect(chip.tone).toBe('err');
    expect(chip.title).toMatch(/the kernel ran out of memory/);
  });
  it('a stored view keeps its own chip', () => {
    expect(cachedChip(true)!.label).toBe('Cached view');
    expect(cachedChip(false)).toBeNull();
  });
});
