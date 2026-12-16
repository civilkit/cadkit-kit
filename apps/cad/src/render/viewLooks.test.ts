import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE, finishParams, materialParams } from '@kit/viewport';
import type { BodyLookSpec } from '../bodies';
import { applyPartAppearance, viewFaceLooks } from './viewLooks';

describe('applyPartAppearance', () => {
  it('puts the part appearance under each body look: a body with no look gets the part colour and material preset', () => {
    const rows = [{ name: 'A', look: {} as BodyLookSpec }];
    const out = applyPartAppearance(rows, { ...DEFAULT_APPEARANCE, color: '#336699', material: 'matte' });
    expect(out[0].look).toEqual({ color: '#336699', opacity: 1, metallic: 0, roughness: 0.85 });
    const d = finishParams(undefined);
    const def = applyPartAppearance(rows, DEFAULT_APPEARANCE)[0].look;
    expect(def).toMatchObject({ color: DEFAULT_APPEARANCE.color, metallic: d.metalness, roughness: d.roughness });
  });
  it('a body\'s own finish, PBR values, colour and opacity win over the part appearance; clear coat falls back to the part PBR', () => {
    const rows = [
      { name: 'Own', look: { color: '#ff0000', opacity: 0.4, finish: 'chrome' as const } },
      { name: 'Pbr', look: { metallic: 0.2 } },
    ];
    const app = { ...DEFAULT_APPEARANCE, color: '#112233', material: 'matte' as const, pbr: { roughness: 0.5, metalness: 0.1, clearcoat: 0.7 } };
    const out = applyPartAppearance(rows, app);
    expect(out[0].look).toMatchObject({ color: '#ff0000', opacity: 0.4, metallic: 1, roughness: 0.06, clearcoat: 0.7 });
    expect(out[1].look).toMatchObject({ color: '#112233', opacity: 1, metallic: 0.2, roughness: 0.5, clearcoat: 0.7 });
    const glass = applyPartAppearance([{ name: 'G', look: {} as BodyLookSpec }], { ...DEFAULT_APPEARANCE, material: 'glass' })[0].look;
    expect(glass.opacity).toBe(materialParams('glass').opacity);
  });
  it('carries the part\'s procedural wood grain on each row as `wood`, unless the grain is off', () => {
    const rows = [{ name: 'Board', look: { color: '#e0b030' } as BodyLookSpec }];
    const grain = { kind: 'wood' as const, scale: 6, contrast: 0.6, tone: '#4a2c1b', axis: 'x' as const };
    expect(applyPartAppearance(rows, { ...DEFAULT_APPEARANCE, look: grain })[0].wood).toEqual(grain);
    expect(applyPartAppearance(rows, { ...DEFAULT_APPEARANCE, look: { ...grain, off: true } })[0].wood).toBeUndefined();
    expect(applyPartAppearance(rows, DEFAULT_APPEARANCE)[0].wood).toBeUndefined();
  });
});

describe('viewFaceLooks', () => {
  it('resolves document faceAppearance (exact names and prefixes) overlaid by an imported file\'s faces', () => {
    const doc = { faceAppearance: { 'F1.*': { color: '#112233' }, 'F1.a': { finish: 'matte' } } };
    const rows = [{ faces: ['F1.a', 'F1.b', 'F2.a'] }];
    const faces = viewFaceLooks(doc, rows, { 'F2.a': { color: '#abcdef' } });
    expect(faces).toEqual({
      'F1.a': { color: '#112233', finish: 'matte' },
      'F1.b': { color: '#112233' },
      'F2.a': { color: '#abcdef' },
    });
    expect(viewFaceLooks({}, rows)).toEqual({});
  });
});
