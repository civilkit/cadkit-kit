import { describe, expect, it } from 'vitest';
import { PHOTO_DEFAULTS, photoPreviewOn, photoSettings, previewScale, resetPhotoSettings, sanitizePhotoSettings, setPhotoPreview, setPhotoSettings } from './photoSettings';

describe('photo preview settings', () => {
  it('sanitize keeps valid values, clamps ranges, drops junk and falls back to the defaults', () => {
    expect(sanitizePhotoSettings(null)).toEqual(PHOTO_DEFAULTS);
    expect(sanitizePhotoSettings({ spp: 12, exposureEv: 9, envIntensity: 0, backdropBlur: -1, ground: 'yes', env: 'mars' }, 16))
      .toEqual({ spp: 16, exposureEv: 2, envIntensity: 0.2, backdropBlur: 0.4, ground: 'shadow', dof: false, dofBlur: 0.02, env: 'studio', resolution: 'display', look: 'studio' });
    expect(sanitizePhotoSettings({ resolution: 'fast' }).resolution).toBe('fast');
    expect(sanitizePhotoSettings({ resolution: 'huge' }).resolution).toBe('display');
    // the built-in studio backdrop never goes sharper than 40% (the raw studio HDRI is dark); a scene environment can be sharp
    expect(sanitizePhotoSettings({ backdropBlur: 0.05, env: 'studio' }).backdropBlur).toBe(0.4);
    expect(sanitizePhotoSettings({ backdropBlur: 0.05, env: 'scene' }).backdropBlur).toBe(0.05);
    expect(sanitizePhotoSettings({ spp: 32, exposureEv: -0.5, envIntensity: 1.25, backdropBlur: 0.35, ground: 'none', dof: false, dofBlur: 0.02, env: 'scene', resolution: 'fast' }, 8))
      .toEqual({ spp: 32, exposureEv: -0.5, envIntensity: 1.25, backdropBlur: 0.35, ground: 'none', dof: false, dofBlur: 0.02, env: 'scene', resolution: 'fast', look: 'studio' });
    // Dark studio keeps its own backdrop blur (no studio minimum) and is a valid look; an unknown look falls back to Studio
    expect(sanitizePhotoSettings({ look: 'dark', backdropBlur: 0.2, env: 'studio' })).toMatchObject({ look: 'dark', backdropBlur: 0.2 });
    expect(sanitizePhotoSettings({ look: 'noir' }).look).toBe('studio');
    // a missing sample count takes the fallback (the old stored count), an invalid one too
    expect(sanitizePhotoSettings({ exposureEv: 0.4 }, 8).spp).toBe(8);
    expect(sanitizePhotoSettings({ spp: 7 }, 8).spp).toBe(8);
    expect(sanitizePhotoSettings({ spp: 7 }).spp).toBe(16);
  });

  it('changing settings updates the signal with clamped values; reset restores the defaults', () => {
    resetPhotoSettings();
    setPhotoSettings({ exposureEv: 1.5, backdropBlur: 0.2, ground: 'none' });
    expect(photoSettings.value).toMatchObject({ spp: 16, exposureEv: 1.5, backdropBlur: 0.4, ground: 'none' });   // studio keeps at least 40% blur
    setPhotoSettings({ exposureEv: 99, spp: 32 });
    expect(photoSettings.value).toMatchObject({ spp: 32, exposureEv: 2 });
    resetPhotoSettings();
    expect(photoSettings.value).toEqual(PHOTO_DEFAULTS);
  });

  it('the on/off signal flips', () => {
    setPhotoPreview(false);
    expect(photoPreviewOn.value).toBe(false);
    setPhotoPreview(true);
    expect(photoPreviewOn.value).toBe(true);
    setPhotoPreview(false);
    expect(photoPreviewOn.value).toBe(false);
  });
});

describe('previewScale', () => {
  it('Display follows the device pixel ratio up to 2 (and 9 megapixels); Fast caps the long side at 2400 px', () => {
    expect(previewScale(1400, 900, 'display', 1)).toBe(1);
    expect(previewScale(1400, 900, 'display', 2)).toBe(2);
    expect(previewScale(2000, 910, 'display', 2)).toBe(2);                 // 4000 x 1820 = 7.3 MP: exact screen pixels
    expect(previewScale(2560, 1440, 'display', 2)).toBeCloseTo(Math.sqrt(9_000_000 / (2560 * 1440)), 6);   // 5K: capped near 4000 x 2250
    expect(previewScale(2000, 910, 'fast', 2)).toBeCloseTo(2400 / 2000, 6);
    expect(previewScale(2560, 1440, 'fast', 2)).toBeCloseTo(2400 / 2560, 6);
    expect(previewScale(1000, 700, 'fast', 2)).toBe(2);
  });
});
