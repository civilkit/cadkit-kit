import { describe, expect, it } from 'vitest';
import { envBlob, floorBody, groundProjection, GROUNDS } from './ground';
import { PHOTO_DEFAULTS, sanitizePhotoSettings } from './photoSettings';

const box = { min: [-10, -20, 5] as [number, number, number], max: [30, 20, 45] as [number, number, number] };

describe('ground presets', () => {
  it('are soft shadow (the default), none, two floors and the environment as floor', () => {
    expect(GROUNDS).toEqual(['shadow', 'none', 'white', 'dark', 'hdri']);
    expect(PHOTO_DEFAULTS.ground).toBe('shadow');
    expect(sanitizePhotoSettings({ ground: 'dark' }).ground).toBe('dark');
    expect(sanitizePhotoSettings({ ground: 'lava' }).ground).toBe('shadow');
  });
  it('keep the floor off for someone who had switched the floor shadow off', () => {
    expect(sanitizePhotoSettings({ floorShadow: false }).ground).toBe('none');
  });
  it('lay a solid floor just under the part, wide around it, facing up', () => {
    const f = floorBody(box, 'z', 'white')!;
    const xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < f.positions.length; i += 3) { xs.push(f.positions[i]!); zs.push(f.positions[i + 2]!); }
    expect(Math.max(...zs)).toBeLessThan(5);
    expect(Math.min(...zs)).toBeGreaterThan(4.9);
    expect(Math.min(...xs)).toBeLessThan(-200);
    expect(f.normals![2]).toBe(1);
    const [a, b, c] = [0, 3, 6].map((i) => [f.positions[i]!, f.positions[i + 1]!]);
    expect((b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!)).toBeGreaterThan(0);   // wound to face up
  });
  it('stand the floor on the up axis, gloss for the dark one, matte for the white one', () => {
    const y = floorBody(box, 'y', 'dark')!;
    expect(y.positions[1]).toBeCloseTo(-20.04, 1);
    expect(y.normals![1]).toBe(1);
    expect(y.roughness!).toBeLessThan(0.3);
    expect(floorBody(box, 'y', 'white')!.roughness!).toBeGreaterThan(0.7);
    for (const g of ['shadow', 'none', 'hdri'] as const) expect(floorBody(box, 'y', g)).toBeNull();
  });
  it('project the environment onto a floor at the size of the part, in metres', () => {
    expect(groundProjection(box, 'z', 'hdri')).toEqual({ level: 0.005, height: 0.12, radius: 0.8 });
    expect(groundProjection(box, 'z', 'shadow')).toBeNull();
  });
});

describe('your own environment picture', () => {
  it('is tagged as what it is, so the tracer reads it', () => {
    expect(envBlob(new File(['x'], 'Sky.HDR')).type).toBe('image/vnd.radiance');
    expect(envBlob(new File(['x'], 'shop.exr')).type).toBe('image/x-exr');
    expect(() => envBlob(new File(['x'], 'photo.jpg'))).toThrow();
  });
  it('is not remembered after a reload, since the file is gone with the page', () => {
    expect(sanitizePhotoSettings({ env: 'file' }).env).toBe('file');
    expect(sanitizePhotoSettings({ env: 'file' }, 16, true).env).toBe('studio');
  });
});
